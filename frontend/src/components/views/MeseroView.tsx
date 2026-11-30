'use client';

import React, { useState } from 'react';
import { Mesa, Categoria, Plato, Pedido, EstadoPedido } from '@/types';
import {
  Plus,
  Minus,
  Trash2,
  Send,
  Check,
  BellRing,
  ArrowUpRight,
  Clock,
  Receipt,
  Printer,
  Search,
  AlertTriangle,
  ShoppingBag,
  ChevronDown,
  ChevronUp,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { soundManager } from '@/lib/audio';

interface MeseroViewProps {
  mesas: Mesa[];
  categorias: Categoria[];
  platos: Plato[];
  pedidos?: Pedido[];
  currentUserId?: number;
  onOrderCreated: (pedido: any) => void;
  onUpdatePedidoEstado?: (pedidoId: number, estado: EstadoPedido) => Promise<void>;
  onGenerarCuenta?: (mesaId: number) => Promise<void>;
  onDesocuparMesa?: (mesaId: number) => Promise<void>;
  showToast: (msg: string, type?: 'success' | 'alert' | 'error') => void;
}

interface CartItem {
  plato: Plato;
  cantidad: number;
  notas: string;
}

export const MeseroView: React.FC<MeseroViewProps> = ({
  mesas,
  categorias,
  platos,
  pedidos = [],
  currentUserId,
  onOrderCreated,
  onUpdatePedidoEstado,
  onGenerarCuenta,
  onDesocuparMesa,
  showToast,
}) => {
  const [selectedMesaId, setSelectedMesaId] = useState<number>(mesas[0]?.id || 1);
  const [selectedCategoriaId, setSelectedCategoriaId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [disponibilidadFiltro, setDisponibilidadFiltro] = useState<
    'todos' | 'disponibles' | 'agotados'
  >('todos');
  const [cart, setCart] = useState<CartItem[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deliveringId, setDeliveringId] = useState<number | null>(null);
  const [isDesocupando, setIsDesocupando] = useState(false);
  const [showCuentaModal, setShowCuentaModal] = useState(false);
  const [showExcepcionModal, setShowExcepcionModal] = useState(false);
  const [motivoExcepcion, setMotivoExcepcion] = useState('Cliente canceló pedido');
  const [isGenerandoCuenta, setIsGenerandoCuenta] = useState(false);

  // Estados UI propios del diseño POS 3 zonas + drawer tablet/móvil
  const [showServidoDetail, setShowServidoDetail] = useState(false);
  const [showCocinaDetail, setShowCocinaDetail] = useState(false);
  const [isMobileTicketOpen, setIsMobileTicketOpen] = useState(false);

  const selectedMesa = mesas.find((m) => m.id === selectedMesaId);

  // Pedidos listos en cocina que esperan ser recogidos y servidos por el mesero
  const pedidosListos = pedidos.filter((p) => p.estado === 'LISTO');

  // Comandas activas (no pagadas ni canceladas) para la mesa seleccionada
  const pedidosMesaActual = pedidos.filter(
    (p) => p.mesaId === selectedMesaId && p.estado !== 'CANCELADO' && p.estado !== 'PAGADO'
  );
  const pedidosListosMesaActual = pedidosMesaActual.filter((p) => p.estado === 'LISTO');
  const pedidosCocinandoMesaActual = pedidosMesaActual.filter(
    (p) => p.estado === 'EN_PREPARACION' || p.estado === 'PENDIENTE'
  );
  const pedidosEntregadosMesaActual = pedidosMesaActual.filter((p) => p.estado === 'ENTREGADO');

  // Totales acumulados de cuenta para la mesa seleccionada
  const totalCuentaMesaActual = pedidosMesaActual.reduce((acc, p) => acc + Number(p.total), 0);
  const totalServidoMesaActual = pedidosEntregadosMesaActual.reduce(
    (acc, p) => acc + Number(p.total),
    0
  );
  const subtotalCuentaMesaActual = Number((totalCuentaMesaActual / 1.18).toFixed(2));
  const igvCuentaMesaActual = Number((totalCuentaMesaActual - subtotalCuentaMesaActual).toFixed(2));
  const puedeGenerarCuenta =
    pedidosEntregadosMesaActual.length > 0 &&
    pedidosCocinandoMesaActual.length === 0 &&
    pedidosListosMesaActual.length === 0;

  // Estado de ocupación de la mesa activa
  const isMesaActualOcupada =
    selectedMesa?.estado === 'OCUPADA' ||
    selectedMesa?.estado === 'EN_PAGO' ||
    pedidosMesaActual.length > 0;

  // Filtrado de carta por categoría, disponibilidad y búsqueda
  const filteredPlatos = platos.filter((p) => {
    if (selectedCategoriaId && p.categoriaId !== selectedCategoriaId) return false;
    if (disponibilidadFiltro === 'disponibles' && !p.activo) return false;
    if (disponibilidadFiltro === 'agotados' && p.activo) return false;
    if (searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      const matchName = p.nombre.toLowerCase().includes(q);
      const matchDesc = p.descripcion?.toLowerCase().includes(q);
      if (!matchName && !matchDesc) return false;
    }
    return true;
  });

  // Agregar plato al carrito
  const addToCart = (plato: Plato) => {
    setCart((prev) => {
      const existing = prev.find((item) => item.plato.id === plato.id);
      if (existing) {
        return prev.map((item) =>
          item.plato.id === plato.id ? { ...item, cantidad: item.cantidad + 1 } : item
        );
      }
      return [...prev, { plato, cantidad: 1, notas: '' }];
    });
  };

  // Modificar cantidad
  const updateQuantity = (platoId: number, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.plato.id === platoId) {
            const newQty = item.cantidad + delta;
            return newQty > 0 ? { ...item, cantidad: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as CartItem[]
    );
  };

  // Modificar nota personalizada
  const updateNotes = (platoId: number, notas: string) => {
    setCart((prev) =>
      prev.map((item) => (item.plato.id === platoId ? { ...item, notas } : item))
    );
  };

  // Quitar plato
  const removeFromCart = (platoId: number) => {
    setCart((prev) => prev.filter((item) => item.plato.id !== platoId));
  };

  // Total y cantidad de ítems en carrito
  const total = cart.reduce(
    (sum, item) => sum + Number(item.plato.precio) * item.cantidad,
    0
  );
  const totalCartItems = cart.reduce((sum, item) => sum + item.cantidad, 0);

  // Confirmar entrega de pedido a la mesa
  const handleConfirmDelivery = async (pedidoId: number) => {
    setDeliveringId(pedidoId);
    try {
      if (onUpdatePedidoEstado) {
        await onUpdatePedidoEstado(pedidoId, 'ENTREGADO');
      } else {
        await api.actualizarEstadoPedido(pedidoId, 'ENTREGADO');
      }
      soundManager.playActionComplete();
      showToast(`Comanda #${pedidoId} marcada como entregada en mesa`, 'success');
    } catch (err: any) {
      showToast(err.message || 'Error al confirmar entrega', 'error');
    } finally {
      setDeliveringId(null);
    }
  };

  // Desocupar la mesa por excepción
  const handleDesocuparMesaClick = async () => {
    if (!selectedMesa) return;
    setIsDesocupando(true);
    try {
      if (onDesocuparMesa) {
        await onDesocuparMesa(selectedMesa.id);
      } else {
        await api.actualizarMesa(selectedMesa.id, { estado: 'DISPONIBLE' });
        showToast(`Mesa #${selectedMesa.numero} desocupada y disponible`, 'success');
      }
      soundManager.playActionComplete();
    } catch (err: any) {
      showToast(err.message || 'Error al desocupar mesa', 'error');
    } finally {
      setIsDesocupando(false);
    }
  };

  // Enviar pedido a cocina
  const handleConfirmOrder = async () => {
    if (cart.length === 0) {
      showToast('Seleccione al menos un ítem de la carta para registrar la orden', 'alert');
      return;
    }

    setIsSubmitting(true);
    try {
      const payload = {
        mesaId: selectedMesaId,
        usuarioId: currentUserId,
        total: parseFloat(total.toFixed(2)),
        detalles: cart.map((item) => ({
          platoId: item.plato.id,
          cantidad: item.cantidad,
          precioUnitario: Number(item.plato.precio),
          notas: item.notas.trim() || undefined,
        })),
      };

      const res = await api.crearPedido(payload);
      soundManager.playActionComplete();
      showToast(`Comanda #${res.pedido.id} enviada a cocina`, 'success');
      setCart([]);
      setIsMobileTicketOpen(false);
      onOrderCreated(res.pedido);
    } catch (err: any) {
      showToast(err.message || 'Error al registrar pedido', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Estado visual resumido por mesa (reutilizado en sidebar tablet/desktop y franja móvil)
  const getMesaStatusMeta = (mesa: Mesa) => {
    const pedidosMesa = pedidos.filter(
      (p) => p.mesaId === mesa.id && p.estado !== 'CANCELADO' && p.estado !== 'PAGADO'
    );
    const hasListo = pedidosMesa.some((p) => p.estado === 'LISTO');
    const hasCocinando = pedidosMesa.some((p) => p.estado === 'EN_PREPARACION');
    const hasPendiente = pedidosMesa.some((p) => p.estado === 'PENDIENTE');
    const isEnPago = mesa.estado === 'EN_PAGO';
    const isOcupada = mesa.estado === 'OCUPADA' || isEnPago || pedidosMesa.length > 0;
    const montoMesa = pedidosMesa.reduce((acc, p) => acc + Number(p.total), 0);

    let label = 'Libre';
    let badgeClass =
      'bg-sage-100 dark:bg-sage-900/40 text-sage-800 dark:text-sage-300';

    if (hasListo) {
      label = '¡Listo!';
      badgeClass =
        'bg-amberPastel-200 dark:bg-amberPastel-900/70 text-amberPastel-900 dark:text-amberPastel-200';
    } else if (hasCocinando) {
      label = 'Cocinando';
      badgeClass =
        'bg-sand-200 dark:bg-slateSurface-600 text-charcoal-800 dark:text-[#E2E6E3]';
    } else if (hasPendiente) {
      label = 'En cola';
      badgeClass =
        'bg-sand-100 dark:bg-slateSurface-600 text-charcoal-700 dark:text-[#D5DCD7]';
    } else if (isEnPago) {
      label = 'En pago';
      badgeClass =
        'bg-sage-200 dark:bg-sage-800/80 text-sage-900 dark:text-sage-100';
    } else if (isOcupada) {
      label = 'Ocupada';
      badgeClass =
        'bg-amberPastel-100 dark:bg-amberPastel-900/50 text-amberPastel-800 dark:text-amberPastel-200';
    }

    return { hasListo, hasCocinando, isEnPago, isOcupada, montoMesa, label, badgeClass };
  };

  // Contenido unificado del Ticket Derecho (compartido entre columna desktop/tablet-landscape y drawer móvil/tablet-portrait)
  const renderTicketPanelContent = (inDrawer = false) => (
    <div className="flex flex-col h-full">
      {/* Cabecera de Mesa Activa + Acciones Rápidas */}
      <div className="p-4 sm:p-5 border-b border-sand-100 dark:border-slateSurface-600">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center space-x-2">
              <h3 className="text-base sm:text-lg font-bold text-charcoal-900 dark:text-[#F0F2EF] truncate">
                Mesa #{selectedMesa?.numero}{' '}
                <span className="text-xs font-medium text-charcoal-500 dark:text-[#A8B0AB]">
                  ({selectedMesa?.capacidad} pers.)
                </span>
              </h3>
            </div>
            <p className="text-xs text-charcoal-600 dark:text-[#A8B0AB] mt-0.5">
              {selectedMesa?.estado === 'EN_PAGO'
                ? 'Cuenta solicitada en Caja'
                : isMesaActualOcupada
                ? 'Comensales en atención'
                : 'Mesa libre para nueva orden'}
            </p>
          </div>

          <div className="flex items-center space-x-1.5 shrink-0">
            <span
              className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                selectedMesa?.estado === 'EN_PAGO'
                  ? 'bg-sage-100 dark:bg-sage-900/60 text-sage-800 dark:text-sage-200'
                  : isMesaActualOcupada
                  ? 'bg-amberPastel-100 dark:bg-amberPastel-900/50 text-amberPastel-800 dark:text-amberPastel-200'
                  : 'bg-sage-50 dark:bg-sage-900/40 text-sage-700 dark:text-sage-300 border border-sage-200/70 dark:border-sage-700/40'
              }`}
            >
              {selectedMesa?.estado === 'EN_PAGO'
                ? 'En pago'
                : isMesaActualOcupada
                ? 'Ocupada'
                : 'Libre'}
            </span>

            {inDrawer && (
              <button
                type="button"
                onClick={() => setIsMobileTicketOpen(false)}
                aria-label="Cerrar panel de ticket"
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-sand-200 dark:border-slateSurface-600 text-charcoal-600 dark:text-[#D5DCD7] hover:bg-sand-100 dark:hover:bg-slateSurface-700"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Botones de Cuenta / Liberación por Excepción */}
        {isMesaActualOcupada && (
          <div className="mt-3.5 space-y-1.5">
            <div className="flex items-center gap-2">
              {pedidosMesaActual.length > 0 && (
                <button
                  onClick={() => setShowCuentaModal(true)}
                  disabled={!puedeGenerarCuenta}
                  className="min-h-[42px] flex-1 flex items-center justify-center space-x-1.5 rounded-xl bg-sage-600 hover:bg-sage-700 dark:bg-sage-600 dark:hover:bg-sage-500 px-3 py-2 text-xs sm:text-sm font-bold text-white disabled:bg-sand-200 dark:disabled:bg-slateSurface-700 disabled:text-charcoal-500 dark:disabled:text-[#8E9791] disabled:cursor-not-allowed btn-action shadow-xs transition-all"
                >
                  <Receipt className="h-4 w-4 shrink-0" />
                  <span className="truncate tabular-nums">
                    Generar Cuenta (S/ {totalCuentaMesaActual.toFixed(2)})
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowExcepcionModal(true)}
                title="Liberar mesa por excepción"
                className="min-h-[42px] inline-flex items-center justify-center space-x-1 rounded-xl border border-sand-200 dark:border-slateSurface-600 px-3 py-2 text-xs font-semibold text-charcoal-600 dark:text-[#B4BCB7] hover:text-terracotta-600 dark:hover:text-terracotta-300 hover:border-terracotta-300 dark:hover:border-terracotta-700/60 transition-colors shrink-0"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>Liberar</span>
              </button>
            </div>

            {pedidosMesaActual.length > 0 && !puedeGenerarCuenta && (
              <p className="text-[11px] text-charcoal-500 dark:text-[#A8B0AB]">
                Cuenta habilitada cuando todos los platos estén entregados en mesa.
              </p>
            )}
          </div>
        )}
      </div>

      {/* Resúmenes Compactos Colapsables (Listos / Servidos / En Cocina) */}
      {(pedidosListosMesaActual.length > 0 ||
        pedidosEntregadosMesaActual.length > 0 ||
        pedidosCocinandoMesaActual.length > 0) && (
        <div className="border-b border-sand-100 dark:border-slateSurface-600 divide-y divide-sand-100 dark:divide-slateSurface-600 bg-sand-50/50 dark:bg-slateSurface-700/30">
          {/* Platos Listos para Entregar */}
          {pedidosListosMesaActual.length > 0 && (
            <div className="p-3.5 bg-amberPastel-50/90 dark:bg-amberPastel-900/25 space-y-2">
              <div className="flex items-center space-x-2 text-amberPastel-900 dark:text-amberPastel-200">
                <BellRing className="h-4 w-4 animate-pulse text-amberPastel-700 dark:text-amberPastel-300 shrink-0" />
                <span className="text-xs font-bold">
                  ¡Listo para servir ({pedidosListosMesaActual.length})!
                </span>
              </div>
              {pedidosListosMesaActual.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-amberPastel-200 dark:border-amberPastel-700/40 bg-white dark:bg-slateSurface-800 p-2.5 text-xs space-y-2"
                >
                  <div className="flex justify-between font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                    <span>Comanda #{p.id}</span>
                    <span className="text-amberPastel-800 dark:text-amberPastel-300">Listo</span>
                  </div>
                  <p className="text-charcoal-700 dark:text-[#D5DCD7] leading-snug">
                    {p.detalles?.map((d) => `${d.cantidad}x ${d.plato?.nombre}`).join(', ')}
                  </p>
                  <button
                    onClick={() => handleConfirmDelivery(p.id)}
                    disabled={deliveringId === p.id}
                    className="min-h-[38px] w-full flex items-center justify-center space-x-1.5 rounded-lg bg-sage-600 hover:bg-sage-700 py-1.5 text-xs font-semibold text-white disabled:opacity-50 btn-action"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>
                      {deliveringId === p.id ? 'Marcando...' : 'Confirmar Entrega en Mesa'}
                    </span>
                  </button>
                </div>
              ))}
            </div>
          )}

          {/* Acordeón Compacto: Consumo Servido */}
          {pedidosEntregadosMesaActual.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowServidoDetail((v) => !v)}
                className="w-full min-h-[42px] px-4 py-2 flex items-center justify-between text-xs font-semibold text-charcoal-800 dark:text-[#E2E6E3] hover:bg-sand-100/70 dark:hover:bg-slateSurface-700/60 transition-colors"
              >
                <span>
                  Consumo Servido: {pedidosEntregadosMesaActual.length}{' '}
                  {pedidosEntregadosMesaActual.length === 1 ? 'comanda' : 'comandas'} ·{' '}
                  <strong className="text-sage-700 dark:text-sage-300 tabular-nums">
                    S/ {totalServidoMesaActual.toFixed(2)}
                  </strong>
                </span>
                {showServidoDetail ? (
                  <ChevronUp className="h-4 w-4 text-charcoal-500 dark:text-[#A8B0AB]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-charcoal-500 dark:text-[#A8B0AB]" />
                )}
              </button>
              {showServidoDetail && (
                <div className="px-4 pb-3 space-y-1.5">
                  {pedidosEntregadosMesaActual.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-lg bg-white dark:bg-slateSurface-800 border border-sand-200/80 dark:border-slateSurface-600 px-3 py-2 text-xs"
                    >
                      <div className="flex justify-between font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                        <span>Comanda #{p.id}</span>
                        <span className="tabular-nums">S/ {Number(p.total).toFixed(2)}</span>
                      </div>
                      <p className="text-[11px] text-charcoal-600 dark:text-[#A8B0AB] mt-0.5">
                        {p.detalles?.map((d) => `${d.cantidad}x ${d.plato?.nombre}`).join(', ')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Acordeón Compacto: En Cocina */}
          {pedidosCocinandoMesaActual.length > 0 && (
            <div>
              <button
                type="button"
                onClick={() => setShowCocinaDetail((v) => !v)}
                className="w-full min-h-[40px] px-4 py-2 flex items-center justify-between text-xs font-semibold text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-100/70 dark:hover:bg-slateSurface-700/60 transition-colors"
              >
                <span className="flex items-center space-x-1.5">
                  <Clock className="h-3.5 w-3.5 text-amberPastel-600 dark:text-amberPastel-400" />
                  <span>
                    En Cocina: {pedidosCocinandoMesaActual.length}{' '}
                    {pedidosCocinandoMesaActual.length === 1 ? 'comanda' : 'comandas'}
                  </span>
                </span>
                {showCocinaDetail ? (
                  <ChevronUp className="h-4 w-4 text-charcoal-500 dark:text-[#A8B0AB]" />
                ) : (
                  <ChevronDown className="h-4 w-4 text-charcoal-500 dark:text-[#A8B0AB]" />
                )}
              </button>
              {showCocinaDetail && (
                <div className="px-4 pb-3 space-y-1.5">
                  {pedidosCocinandoMesaActual.map((p) => (
                    <div
                      key={p.id}
                      className="rounded-lg bg-white dark:bg-slateSurface-800 border border-sand-200/80 dark:border-slateSurface-600 px-3 py-2 text-xs"
                    >
                      <div className="flex justify-between font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                        <span>Comanda #{p.id}</span>
                        <span className="text-[11px] font-medium text-charcoal-500 dark:text-[#A8B0AB]">
                          {p.estado === 'PENDIENTE' ? 'En cola' : 'Preparando'}
                        </span>
                      </div>
                      <p className="text-[11px] text-charcoal-600 dark:text-[#A8B0AB] mt-0.5">
                        {p.detalles?.map((d) => `${d.cantidad}x ${d.plato?.nombre}`).join(', ')}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Tomar Comanda (Lista de ítems en carrito) */}
      <div className="flex-1 flex flex-col min-h-0 p-4 sm:p-5">
        <div className="flex items-center justify-between pb-3">
          <h4 className="text-sm sm:text-base font-bold text-charcoal-900 dark:text-[#F0F2EF]">
            Tomar Comanda
          </h4>
          <span className="rounded-full bg-sand-100 dark:bg-slateSurface-700 px-2.5 py-0.5 text-xs font-semibold text-charcoal-700 dark:text-[#E2E6E3]">
            {totalCartItems} {totalCartItems === 1 ? 'ítem' : 'ítems'}
          </span>
        </div>

        <div className="flex-1 max-h-[300px] lg:max-h-[320px] space-y-2.5 overflow-y-auto pr-1">
          {cart.length === 0 ? (
            <div className="py-8 px-4 rounded-xl border border-dashed border-sand-200 dark:border-slateSurface-600 text-center text-xs sm:text-sm text-charcoal-500 dark:text-[#A8B0AB]">
              Toque <strong>+ Agregar</strong> en la carta para armar la comanda
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.plato.id}
                className="rounded-xl border border-sand-100 dark:border-slateSurface-600 bg-sand-50/70 dark:bg-slateSurface-700/70 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs sm:text-sm font-semibold text-charcoal-900 dark:text-[#F0F2EF] leading-tight">
                    {item.plato.nombre}
                  </span>
                  <span className="text-xs sm:text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums whitespace-nowrap">
                    S/ {(Number(item.plato.precio) * item.cantidad).toFixed(2)}
                  </span>
                </div>

                <input
                  type="text"
                  value={item.notas}
                  onChange={(e) => updateNotes(item.plato.id, e.target.value)}
                  placeholder="Nota para cocina (ej. sin azúcar)..."
                  className="mt-2 w-full min-h-[36px] rounded-lg border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 px-2.5 py-1 text-xs text-charcoal-800 dark:text-[#F0F2EF] placeholder:text-charcoal-400 dark:placeholder:text-[#8E9791] focus:border-sage-500 focus:outline-none"
                />

                <div className="mt-2.5 flex items-center justify-between">
                  <div className="flex items-center space-x-1.5">
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.plato.id, -1)}
                      aria-label="Disminuir cantidad"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 text-charcoal-700 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-7 text-center text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums">
                      {item.cantidad}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateQuantity(item.plato.id, 1)}
                      aria-label="Aumentar cantidad"
                      className="flex h-9 w-9 items-center justify-center rounded-lg border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 text-charcoal-700 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => removeFromCart(item.plato.id)}
                    aria-label="Quitar ítem"
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-charcoal-400 dark:text-[#8E9791] hover:text-terracotta-600 dark:hover:text-terracotta-300 hover:bg-terracotta-50 dark:hover:bg-terracotta-900/20 btn-action"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Pie Fijo: Subtotal, Total y Botón Enviar a Cocina */}
        <div className="mt-4 pt-3.5 border-t border-sand-100 dark:border-slateSurface-600 space-y-2">
          <div className="flex items-center justify-between text-xs text-charcoal-600 dark:text-[#A8B0AB]">
            <span>Subtotal orden</span>
            <span className="font-medium tabular-nums">S/ {total.toFixed(2)}</span>
          </div>
          <div className="flex items-center justify-between text-base sm:text-lg font-bold text-charcoal-900 dark:text-[#F0F2EF]">
            <span>Total</span>
            <span className="text-sage-700 dark:text-sage-300 tabular-nums">
              S/ {total.toFixed(2)}
            </span>
          </div>

          <button
            type="button"
            onClick={handleConfirmOrder}
            disabled={cart.length === 0 || isSubmitting}
            className="mt-2 min-h-[48px] flex w-full items-center justify-center space-x-2 rounded-xl bg-sage-600 hover:bg-sage-700 dark:bg-sage-600 dark:hover:bg-sage-500 py-3 text-sm sm:text-base font-bold text-white disabled:opacity-40 btn-action shadow-xs transition-all"
          >
            <Send className="h-4 w-4" />
            <span>{isSubmitting ? 'Enviando...' : 'Enviar a Cocina'}</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-4 sm:px-6 sm:py-5 pb-24 lg:pb-8">
      {/* 0. Alerta Persistente de Comandas Listas para Servir */}
      {pedidosListos.length > 0 && (
        <div className="mb-5 rounded-2xl border border-amberPastel-300 dark:border-amberPastel-600/60 bg-amberPastel-50/90 dark:bg-amberPastel-900/25 p-4 shadow-sm animate-feedback">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-amberPastel-200 dark:border-amberPastel-700/40">
            <div className="flex items-center space-x-2.5">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amberPastel-200 dark:bg-amberPastel-900/70 text-amberPastel-800 dark:text-amberPastel-200">
                <BellRing className="h-4 w-4 animate-pulse" />
              </span>
              <h3 className="text-sm sm:text-base font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                Comandas listas en cocina para recoger ({pedidosListos.length})
              </h3>
            </div>
            <span className="self-start sm:self-auto rounded-full bg-amberPastel-200 dark:bg-amberPastel-900/60 px-3 py-1 text-xs font-bold text-amberPastel-900 dark:text-amberPastel-200">
              Atención requerida
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {pedidosListos.map((p) => {
              const mesaNum =
                p.mesa?.numero || mesas.find((m) => m.id === p.mesaId)?.numero || p.mesaId;
              const itemsList =
                p.detalles && p.detalles.length > 0
                  ? p.detalles.map((d) => `${d.cantidad}x ${d.plato?.nombre || 'Ítem'}`).join(', ')
                  : 'Ítems preparados';

              return (
                <div
                  key={p.id}
                  className="flex flex-col justify-between rounded-xl border border-amberPastel-200 dark:border-amberPastel-700/40 bg-white dark:bg-slateSurface-800 p-3 shadow-2xs"
                >
                  <div>
                    <div className="flex items-center justify-between">
                      <span className="rounded-lg bg-amberPastel-100 dark:bg-amberPastel-900/50 px-2.5 py-0.5 text-xs font-bold text-amberPastel-900 dark:text-amberPastel-200">
                        Mesa #{mesaNum}
                      </span>
                      <span className="text-xs font-semibold text-charcoal-500 dark:text-[#A8B0AB]">
                        Comanda #{p.id}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs sm:text-sm font-medium text-charcoal-800 dark:text-[#E2E6E3] line-clamp-2">
                      {itemsList}
                    </p>
                  </div>

                  <div className="mt-2.5 pt-2 border-t border-sand-100 dark:border-slateSurface-600 flex items-center justify-between gap-2">
                    <button
                      onClick={() => setSelectedMesaId(p.mesaId)}
                      className="inline-flex items-center space-x-1 text-xs font-semibold text-charcoal-700 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF] underline underline-offset-2 btn-action"
                    >
                      <span>Ver mesa</span>
                      <ArrowUpRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      onClick={() => handleConfirmDelivery(p.id)}
                      disabled={deliveringId === p.id}
                      className="min-h-[38px] flex items-center space-x-1.5 rounded-lg bg-sage-600 hover:bg-sage-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 btn-action shadow-xs"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>{deliveringId === p.id ? 'Entregando...' : 'Confirmar Entrega'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Selector Rápido de Mesas en Celulares (< md): barra horizontal táctil sin ocupar altura */}
      <div className="md:hidden mb-4">
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
            Salón ({mesas.length} Mesas)
          </h2>
          <span className="text-xs font-semibold text-sage-700 dark:text-sage-300">
            Activa: Mesa #{selectedMesa?.numero || selectedMesaId}
          </span>
        </div>
        <div className="flex items-stretch gap-2 overflow-x-auto pb-1.5 snap-x">
          {mesas.map((mesa) => {
            const isSelected = mesa.id === selectedMesaId;
            const meta = getMesaStatusMeta(mesa);
            return (
              <button
                key={mesa.id}
                type="button"
                onClick={() => setSelectedMesaId(mesa.id)}
                className={`snap-start shrink-0 min-w-[104px] min-h-[68px] flex flex-col justify-between rounded-xl border p-2.5 text-left transition-all ${
                  isSelected
                    ? 'border-sage-600 dark:border-sage-400 bg-sage-50/70 dark:bg-sage-900/35 ring-2 ring-sage-500/40'
                    : meta.hasListo
                    ? 'border-amberPastel-400 dark:border-amberPastel-600 bg-amberPastel-50/70 dark:bg-amberPastel-900/20'
                    : 'border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800'
                }`}
              >
                <div className="flex items-center justify-between w-full">
                  <span className="text-xs font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                    Mesa {mesa.numero}
                  </span>
                  {meta.hasListo && (
                    <span className="h-2 w-2 rounded-full bg-amberPastel-500 animate-pulse" />
                  )}
                </div>
                <div className="flex items-center justify-between gap-1 mt-1.5">
                  <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                    {meta.label}
                  </span>
                  {meta.montoMesa > 0 && (
                    <span className="text-[10px] font-bold text-charcoal-700 dark:text-[#D5DCD7] tabular-nums">
                      S/{meta.montoMesa.toFixed(0)}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* ARQUITECTURA POS 3 ZONAS:
          - Tablet Vertical (md): Sidebar Mesas (izq) + Carta (der) + Drawer flotante de Ticket
          - Tablet Horizontal & Desktop (lg+): Sidebar Mesas (izq) + Carta (centro) + Ticket (der) */}
      <div className="flex flex-col md:flex-row md:items-start gap-4 lg:gap-5">
        {/* ZONA 1: Sidebar Fijo de Mesas (Visible en Tablet md+ y Desktop lg+) */}
        <aside
          aria-label="Mesas del Salón"
          className="hidden md:flex md:w-44 lg:w-48 xl:w-56 shrink-0 flex-col rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-3 shadow-2xs md:sticky md:top-20 md:max-h-[calc(100vh-6rem)]"
        >
          <div className="flex items-center justify-between px-1 pb-2.5 mb-2 border-b border-sand-100 dark:border-slateSurface-600">
            <h2 className="text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
              Salón ({mesas.length})
            </h2>
            <span className="text-[11px] font-semibold text-charcoal-500 dark:text-[#A8B0AB]">
              M#{selectedMesa?.numero || selectedMesaId}
            </span>
          </div>

          <div className="space-y-2 overflow-y-auto pr-0.5">
            {mesas.map((mesa) => {
              const isSelected = mesa.id === selectedMesaId;
              const meta = getMesaStatusMeta(mesa);

              return (
                <button
                  key={mesa.id}
                  type="button"
                  onClick={() => setSelectedMesaId(mesa.id)}
                  className={`relative w-full min-h-[60px] rounded-xl border p-2.5 text-left transition-all btn-action focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ${
                    isSelected
                      ? meta.hasListo
                        ? 'border-amberPastel-500 bg-amberPastel-50/90 dark:bg-amberPastel-900/35 ring-2 ring-amberPastel-400/50'
                        : 'border-sage-600 dark:border-sage-400 bg-sage-50/70 dark:bg-sage-900/35 ring-1 ring-sage-500/40'
                      : meta.hasListo
                      ? 'border-amberPastel-400 dark:border-amberPastel-600 bg-amberPastel-50/60 dark:bg-amberPastel-900/20 hover:bg-amberPastel-100/60'
                      : 'border-sand-200 dark:border-slateSurface-600 bg-sand-50/40 dark:bg-slateSurface-700/40 hover:border-sand-300 dark:hover:border-slateSurface-500 hover:bg-white dark:hover:bg-slateSurface-700'
                  }`}
                >
                  {meta.hasListo && (
                    <span className="absolute top-2 right-2 flex h-2.5 w-2.5">
                      <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amberPastel-400 opacity-75" />
                      <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-amberPastel-500" />
                    </span>
                  )}

                  <div className="flex items-center justify-between gap-1 pr-3">
                    <span className="text-xs sm:text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                      Mesa {mesa.numero}
                    </span>
                    <span className="text-[11px] font-medium text-charcoal-500 dark:text-[#A8B0AB]">
                      {mesa.capacidad}p
                    </span>
                  </div>

                  <div className="mt-1.5 flex items-center justify-between gap-1.5">
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    {meta.montoMesa > 0 && (
                      <span className="text-[11px] font-bold text-charcoal-800 dark:text-[#E2E6E3] tabular-nums">
                        S/ {meta.montoMesa.toFixed(2)}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </aside>

        {/* ZONA 2: Catálogo Central de Carta (Búsqueda + Categorías envueltas sin scrollbar + Platos) */}
        <section className="flex-1 min-w-0">
          {/* Barra superior de búsqueda + filtro + acceso rápido Ticket en tablet vertical (< lg) */}
          <div className="mb-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400 dark:text-[#8E9791]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar plato o bebida..."
                aria-label="Buscar ítem en la carta"
                className="w-full min-h-[44px] rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 py-2.5 pl-10 pr-9 text-sm text-charcoal-900 dark:text-[#F0F2EF] placeholder:text-charcoal-400 dark:placeholder:text-[#8E9791] focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20 shadow-2xs"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-charcoal-400 hover:text-charcoal-700 dark:hover:text-[#F0F2EF]"
                  aria-label="Limpiar búsqueda"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              <div className="flex flex-1 sm:flex-none items-center rounded-xl bg-sand-100 dark:bg-slateSurface-700 p-1 border border-sand-200/80 dark:border-slateSurface-600 text-xs font-semibold">
                {(
                  [
                    { id: 'todos', label: 'Todos' },
                    { id: 'disponibles', label: 'Disponibles' },
                    { id: 'agotados', label: 'Agotados' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDisponibilidadFiltro(opt.id)}
                    className={`flex-1 sm:flex-none min-h-[36px] rounded-lg px-2.5 sm:px-3 py-1 transition-all whitespace-nowrap ${
                      disponibilidadFiltro === opt.id
                        ? 'bg-white dark:bg-slateSurface-800 text-sage-800 dark:text-sage-300 shadow-2xs'
                        : 'text-charcoal-600 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {/* Acceso Directo a Ticket en Tablet Vertical (md..lg) */}
              <button
                type="button"
                onClick={() => setIsMobileTicketOpen(true)}
                className="hidden md:flex lg:hidden min-h-[44px] items-center space-x-2 rounded-xl bg-sage-600 hover:bg-sage-700 px-3.5 py-2 text-xs font-bold text-white shadow-xs shrink-0 btn-action"
              >
                <ShoppingBag className="h-4 w-4" />
                <span>
                  Ticket M#{selectedMesa?.numero}
                  {totalCartItems > 0 ? ` (${totalCartItems})` : ''}
                </span>
              </button>
            </div>
          </div>

          {/* Categorías con flex-wrap (Cero scrollbar horizontal) */}
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <button
              type="button"
              onClick={() => setSelectedCategoriaId(null)}
              className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-semibold btn-action transition-all ${
                selectedCategoriaId === null
                  ? 'bg-sage-600 text-white shadow-xs'
                  : 'bg-sand-100 dark:bg-slateSurface-700 text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-200 dark:hover:bg-slateSurface-600'
              }`}
            >
              Toda la carta
            </button>
            {categorias.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategoriaId(cat.id)}
                className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs sm:text-sm font-semibold btn-action transition-all ${
                  selectedCategoriaId === cat.id
                    ? 'bg-sage-600 text-white shadow-xs'
                    : 'bg-sand-100 dark:bg-slateSurface-700 text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-200 dark:hover:bg-slateSurface-600'
                }`}
              >
                {cat.nombre}
              </button>
            ))}
          </div>

          {/* Grid de Carta */}
          {filteredPlatos.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-sand-300 dark:border-slateSurface-600 bg-white/70 dark:bg-slateSurface-800/50 p-10 text-center">
              <p className="text-sm font-semibold text-charcoal-800 dark:text-[#F0F2EF]">
                No se encontraron ítems en la carta
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setDisponibilidadFiltro('todos');
                  setSelectedCategoriaId(null);
                }}
                className="mt-3 min-h-[40px] rounded-xl bg-sage-50 dark:bg-sage-900/40 px-4 py-2 text-xs font-semibold text-sage-700 dark:text-sage-300 border border-sage-200 dark:border-sage-700/50 hover:bg-sage-100"
              >
                Limpiar filtros
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {filteredPlatos.map((plato) => {
                const precioNum = Number(plato.precio).toFixed(2);
                const isAvailable = plato.activo;
                const enCarrito = cart.find((c) => c.plato.id === plato.id);

                return (
                  <div
                    key={plato.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 transition-all shadow-2xs ${
                      isAvailable
                        ? enCarrito
                          ? 'border-sage-400 dark:border-sage-500 bg-white dark:bg-slateSurface-800 ring-1 ring-sage-400/40'
                          : 'border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 hover:border-sand-300 dark:hover:border-slateSurface-500'
                        : 'border-sand-200/60 dark:border-slateSurface-700 bg-sand-50/70 dark:bg-slateSurface-800/40 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2.5">
                        <h3 className="text-sm sm:text-base font-bold text-charcoal-900 dark:text-[#F0F2EF] leading-snug">
                          {plato.nombre}
                        </h3>
                        <span className="text-sm sm:text-base font-bold text-sage-700 dark:text-sage-300 whitespace-nowrap tabular-nums">
                          S/ {precioNum}
                        </span>
                      </div>
                      {plato.descripcion && (
                        <p className="mt-1.5 text-xs text-charcoal-600 dark:text-[#A8B0AB] leading-relaxed line-clamp-2">
                          {plato.descripcion}
                        </p>
                      )}
                    </div>

                    <div className="mt-3.5 flex items-center justify-between pt-3 border-t border-sand-100 dark:border-slateSurface-600 gap-2">
                      <span className="text-[11px] font-medium text-charcoal-500 dark:text-[#A8B0AB] truncate">
                        {plato.categoria?.nombre || 'Carta General'}
                      </span>

                      {isAvailable ? (
                        enCarrito ? (
                          <div className="flex items-center space-x-1 rounded-xl bg-sage-50 dark:bg-sage-900/40 border border-sage-200 dark:border-sage-700/50 p-1">
                            <button
                              type="button"
                              onClick={() => updateQuantity(plato.id, -1)}
                              aria-label={`Quitar una unidad de ${plato.nombre}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white dark:bg-slateSurface-800 text-charcoal-700 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="w-6 text-center text-xs sm:text-sm font-bold text-sage-800 dark:text-sage-200 tabular-nums">
                              {enCarrito.cantidad}
                            </span>
                            <button
                              type="button"
                              onClick={() => addToCart(plato)}
                              aria-label={`Agregar otra unidad de ${plato.nombre}`}
                              className="flex h-8 w-8 items-center justify-center rounded-lg bg-sage-600 text-white hover:bg-sage-700 btn-action"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(plato)}
                            className="min-h-[40px] shrink-0 flex items-center space-x-1.5 rounded-xl bg-sage-50 dark:bg-sage-900/40 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-sage-800 dark:text-sage-300 hover:bg-sage-100 dark:hover:bg-sage-900/60 border border-sage-200 dark:border-sage-700/50 btn-action transition-all"
                          >
                            <Plus className="h-4 w-4" />
                            <span>Agregar</span>
                          </button>
                        )
                      ) : (
                        <span className="rounded-xl bg-terracotta-50 dark:bg-terracotta-900/40 px-3 py-1.5 text-xs font-bold text-terracotta-700 dark:text-terracotta-300 border border-terracotta-200/70 dark:border-terracotta-700/50">
                          Agotado
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* ZONA 3: Panel Ticket Fijo a la Derecha (Tablet Horizontal & Desktop lg+) */}
        <aside
          id="panel-comanda"
          aria-label="Ticket de mesa activa"
          className="hidden lg:block lg:w-[330px] xl:w-[375px] shrink-0 rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 shadow-xs sticky top-20 overflow-hidden"
        >
          {renderTicketPanelContent(false)}
        </aside>
      </div>

      {/* Barra Flotante Inferior en Móviles/Tablets Verticales (< lg) */}
      <div className="lg:hidden fixed bottom-4 inset-x-4 z-20">
        <button
          type="button"
          onClick={() => setIsMobileTicketOpen(true)}
          className="w-full min-h-[52px] flex items-center justify-between rounded-2xl bg-sage-700 dark:bg-sage-600 px-5 py-3 text-white shadow-xl ring-1 ring-white/15 btn-action"
        >
          <div className="flex items-center space-x-2.5 min-w-0">
            <ShoppingBag className="h-4 w-4 shrink-0" />
            <span className="text-sm font-bold truncate">
              Mesa #{selectedMesa?.numero} ·{' '}
              {totalCartItems > 0
                ? `${totalCartItems} ${totalCartItems === 1 ? 'ítem en orden' : 'ítems en orden'}`
                : isMesaActualOcupada
                ? 'Ver Cuenta / Comandas'
                : 'Abrir Ticket'}
            </span>
          </div>
          <span className="text-sm font-extrabold tabular-nums shrink-0 ml-2">
            S/{' '}
            {(totalCartItems > 0 ? total : totalCuentaMesaActual).toFixed(2)}
          </span>
        </button>
      </div>

      {/* Slide-Over Drawer de Ticket para Celular y Tablet Vertical (< lg) */}
      {isMobileTicketOpen && (
        <div className="lg:hidden fixed inset-0 z-40 flex justify-end bg-charcoal-900/50 backdrop-blur-xs">
          <div
            className="flex-1"
            onClick={() => setIsMobileTicketOpen(false)}
            aria-hidden="true"
          />
          <div className="w-full max-w-md h-full bg-white dark:bg-slateSurface-800 border-l border-sand-200 dark:border-slateSurface-600 shadow-2xl overflow-y-auto animate-feedback">
            {renderTicketPanelContent(true)}
          </div>
        </div>
      )}

      {/* Modal de Ticket Previo de Cuenta generada en Mesa (RF-09) */}
      {showCuentaModal && selectedMesa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-900/50 p-4 backdrop-blur-xs">
          <div className="printable-ticket w-full max-w-sm rounded-2xl bg-white dark:bg-slateSurface-800 p-6 shadow-2xl border border-sand-200 dark:border-slateSurface-600 font-mono text-xs">
            <div className="no-print print:hidden flex justify-end">
              <button
                onClick={() => setShowCuentaModal(false)}
                aria-label="Cerrar"
                className="rounded-lg p-1.5 text-charcoal-500 dark:text-[#A8B0AB] hover:bg-sand-100 dark:hover:bg-slateSurface-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="text-center border-b border-dashed border-sand-300 dark:border-slateSurface-600 pb-3">
              <h3 className="font-bold text-sm tracking-tight text-charcoal-900 dark:text-[#F0F2EF]">
                LA BODEGA VERDE
              </h3>
              <p className="text-[10px] text-charcoal-600 dark:text-[#A8B0AB]">Barranco, Lima</p>
              <div className="mt-2 inline-block rounded border border-amberPastel-300 dark:border-amberPastel-600 bg-amberPastel-50 dark:bg-amberPastel-900/40 px-2.5 py-0.5 text-[10px] font-bold text-amberPastel-900 dark:text-amberPastel-200">
                CUENTA DE CONSUMO (PREVIA)
              </div>
              <p className="mt-1 text-[10px] font-semibold text-charcoal-600 dark:text-[#A8B0AB]">
                NO VÁLIDO COMO COMPROBANTE DE PAGO
              </p>
            </div>

            <div className="py-2.5 border-b border-dashed border-sand-300 dark:border-slateSurface-600 space-y-1 text-[11px] text-charcoal-800 dark:text-[#E2E6E3]">
              <div className="flex justify-between">
                <span className="font-bold">Mesa: #{selectedMesa.numero}</span>
                <span>{new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
              </div>
              <p>
                Comanda(s): {pedidosMesaActual.map((p) => `#${p.id}`).join(', ')}
              </p>
            </div>

            <div className="py-2.5 max-h-56 print:max-h-none overflow-y-auto print:overflow-visible space-y-1.5 border-b border-dashed border-sand-300 dark:border-slateSurface-600 text-[11px]">
              {pedidosMesaActual.map((p) =>
                p.detalles?.map((det, idx) => (
                  <div
                    key={`${p.id}-${idx}`}
                    className="flex justify-between text-charcoal-800 dark:text-[#E2E6E3]"
                  >
                    <span className="pr-2">
                      {det.cantidad}x {det.plato?.nombre || 'Ítem'}
                    </span>
                    <span className="font-semibold whitespace-nowrap tabular-nums">
                      S/ {(det.cantidad * Number(det.precioUnitario)).toFixed(2)}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="py-2.5 border-b border-dashed border-sand-300 dark:border-slateSurface-600 space-y-1 text-[11px] text-charcoal-800 dark:text-[#E2E6E3]">
              <div className="flex justify-between">
                <span>SUBTOTAL (BASE):</span>
                <span className="tabular-nums">S/ {subtotalCuentaMesaActual.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>I.G.V. (18%):</span>
                <span className="tabular-nums">S/ {igvCuentaMesaActual.toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-1 text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                <span>TOTAL A PAGAR:</span>
                <span className="text-sage-700 dark:text-sage-300 tabular-nums">
                  S/ {totalCuentaMesaActual.toFixed(2)}
                </span>
              </div>
            </div>

            <p className="mt-3 text-center text-[10px] text-charcoal-600 dark:text-[#A8B0AB] font-sans leading-relaxed">
              Presente su número de mesa (#{selectedMesa.numero}) en Caja para realizar el pago y recibir su Boleta o Factura electrónica.
            </p>

            <div className="no-print print:hidden mt-4 flex flex-col space-y-2 font-sans">
              <button
                onClick={async () => {
                  if (!onGenerarCuenta) {
                    setShowCuentaModal(false);
                    return;
                  }
                  setIsGenerandoCuenta(true);
                  try {
                    await onGenerarCuenta(selectedMesa.id);
                    setShowCuentaModal(false);
                    setIsMobileTicketOpen(false);
                  } finally {
                    setIsGenerandoCuenta(false);
                  }
                }}
                disabled={isGenerandoCuenta}
                className="min-h-[44px] w-full rounded-xl bg-sage-600 hover:bg-sage-700 py-2.5 text-xs sm:text-sm font-semibold text-white disabled:opacity-50 btn-action"
              >
                {isGenerandoCuenta ? 'Enviando a Caja...' : 'Confirmar y Enviar Cuenta a Caja'}
              </button>

              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[40px] flex-1 flex items-center justify-center space-x-1.5 rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 py-2 text-xs font-medium text-charcoal-800 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Imprimir Cuenta</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowCuentaModal(false)}
                  className="min-h-[40px] flex-1 rounded-xl border border-sand-300 dark:border-slateSurface-600 py-2 text-xs font-medium text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-50 dark:hover:bg-slateSurface-700"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal de Liberación Excepcional de Mesa */}
      {showExcepcionModal && selectedMesa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-slateSurface-800 p-6 shadow-2xl border border-sand-200 dark:border-slateSurface-600">
            <div className="flex items-center justify-between pb-3 border-b border-sand-200 dark:border-slateSurface-600">
              <div className="flex items-center space-x-2 text-terracotta-600 dark:text-terracotta-300">
                <AlertTriangle className="h-4 w-4" />
                <h3 className="text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                  Liberar Mesa #{selectedMesa.numero} por Excepción
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowExcepcionModal(false)}
                aria-label="Cerrar"
                className="rounded-lg p-1 text-charcoal-500 dark:text-[#A8B0AB] hover:bg-sand-100 dark:hover:bg-slateSurface-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="mt-3 text-xs text-charcoal-600 dark:text-[#B4BCB7] leading-relaxed">
              Esta acción anula las comandas activas no pagadas de la mesa y la devuelve a estado{' '}
              <span className="font-semibold text-charcoal-900 dark:text-[#F0F2EF]">Libre</span>.
              Úsalo solo ante cancelaciones, retiro sin pago o incidencias de estado.
            </p>

            <div className="mt-4 space-y-2">
              <label className="block text-[11px] font-semibold text-charcoal-700 dark:text-[#D5DCD7]">
                Motivo de excepción:
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  'Cliente canceló pedido',
                  'Incidencia / retiro sin pago',
                  'Corrección de estado',
                ].map((mot) => (
                  <button
                    key={mot}
                    type="button"
                    onClick={() => setMotivoExcepcion(mot)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-medium border transition-all ${
                      motivoExcepcion === mot
                        ? 'border-terracotta-400 bg-terracotta-50 dark:bg-terracotta-900/40 text-terracotta-700 dark:text-terracotta-200 font-semibold'
                        : 'border-sand-200 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-100 dark:hover:bg-slateSurface-600'
                    }`}
                  >
                    {mot}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 flex space-x-2">
              <button
                type="button"
                disabled={isDesocupando}
                onClick={async () => {
                  await handleDesocuparMesaClick();
                  setShowExcepcionModal(false);
                  setIsMobileTicketOpen(false);
                }}
                className="min-h-[42px] flex-1 rounded-xl bg-terracotta-600 hover:bg-terracotta-700 py-2 text-xs font-semibold text-white disabled:opacity-50 transition-colors"
              >
                {isDesocupando ? 'Liberando...' : 'Confirmar Liberación'}
              </button>
              <button
                type="button"
                onClick={() => setShowExcepcionModal(false)}
                className="min-h-[42px] flex-1 rounded-xl border border-sand-300 dark:border-slateSurface-600 py-2 text-xs font-medium text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-50 dark:hover:bg-slateSurface-700"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
