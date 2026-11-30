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

  // Total acumulado de cuenta para la mesa seleccionada
  const totalCuentaMesaActual = pedidosMesaActual.reduce((acc, p) => acc + Number(p.total), 0);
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
      onOrderCreated(res.pedido);
    } catch (err: any) {
      showToast(err.message || 'Error al registrar pedido', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const scrollToComanda = () => {
    const el = document.getElementById('panel-comanda');
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6 pb-24 lg:pb-8">
      {/* 0. Alerta Persistente de Comandas Listas para Servir */}
      {pedidosListos.length > 0 && (
        <div className="mb-6 rounded-2xl border border-amberPastel-300 dark:border-amberPastel-600/60 bg-amberPastel-50/90 dark:bg-amberPastel-900/25 p-4 sm:p-5 shadow-sm animate-feedback">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-amberPastel-200 dark:border-amberPastel-700/40">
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

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                  className="flex flex-col justify-between rounded-xl border border-amberPastel-200 dark:border-amberPastel-700/40 bg-white dark:bg-slateSurface-800 p-3.5 shadow-2xs"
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
                    <p className="mt-2 text-xs sm:text-sm font-medium text-charcoal-800 dark:text-[#E2E6E3] line-clamp-2">
                      {itemsList}
                    </p>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-sand-100 dark:border-slateSurface-600 flex items-center justify-between gap-2">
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
                      className="min-h-[36px] flex items-center space-x-1.5 rounded-lg bg-sage-600 hover:bg-sage-700 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 btn-action shadow-xs"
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

      {/* 1. Selector de Mesas del Salón (2x4 móvil, 4x2 tablet, 8x1 desktop -> cero filas huérfanas) */}
      <div className="mb-6">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-charcoal-900 dark:text-[#F0F2EF]">
            Mesas del Salón
          </h2>
          <span className="rounded-lg bg-sand-100 dark:bg-slateSurface-700 px-2.5 py-1 text-xs font-semibold text-charcoal-700 dark:text-[#D5DCD7]">
            Seleccionada: Mesa #{selectedMesa?.numero || selectedMesaId}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
          {mesas.map((mesa) => {
            const isSelected = mesa.id === selectedMesaId;

            const pedidosMesa = pedidos.filter(
              (p) => p.mesaId === mesa.id && p.estado !== 'CANCELADO' && p.estado !== 'PAGADO'
            );
            const pedidosListosMesa = pedidosMesa.filter((p) => p.estado === 'LISTO');
            const pedidosCocinandoMesa = pedidosMesa.filter((p) => p.estado === 'EN_PREPARACION');
            const pedidosPendientesMesa = pedidosMesa.filter((p) => p.estado === 'PENDIENTE');

            const hasListo = pedidosListosMesa.length > 0;
            const hasCocinando = pedidosCocinandoMesa.length > 0;
            const hasPendiente = pedidosPendientesMesa.length > 0;
            const isEnPago = mesa.estado === 'EN_PAGO';
            const isOcupada =
              mesa.estado === 'OCUPADA' || isEnPago || pedidosMesa.length > 0;

            return (
              <button
                key={mesa.id}
                onClick={() => setSelectedMesaId(mesa.id)}
                className={`relative flex min-h-[96px] flex-col items-center justify-center rounded-2xl border p-3 btn-action transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ${
                  isSelected
                    ? hasListo
                      ? 'border-amberPastel-500 bg-amberPastel-50 dark:bg-amberPastel-900/30 ring-2 ring-amberPastel-400 shadow-sm'
                      : hasCocinando
                      ? 'border-sand-400 dark:border-sage-500 bg-sand-100 dark:bg-slateSurface-700 ring-2 ring-sage-500 shadow-xs'
                      : 'border-sage-600 dark:border-sage-400 bg-white dark:bg-slateSurface-800 ring-2 ring-sage-500 dark:ring-sage-400 shadow-xs'
                    : hasListo
                    ? 'border-amberPastel-400 dark:border-amberPastel-600 bg-amberPastel-50/70 dark:bg-amberPastel-900/20 hover:bg-amberPastel-100/60 ring-1 ring-amberPastel-300'
                    : hasCocinando
                    ? 'border-sand-300 dark:border-slateSurface-600 bg-sand-50/90 dark:bg-slateSurface-800/90 hover:bg-sand-100 dark:hover:bg-slateSurface-700'
                    : isEnPago
                    ? 'border-sage-300 dark:border-sage-700 bg-sage-50/60 dark:bg-sage-900/20 hover:bg-sage-50 dark:hover:bg-sage-900/30'
                    : isOcupada
                    ? 'border-amberPastel-200 dark:border-amberPastel-700/40 bg-amberPastel-50/40 dark:bg-amberPastel-900/15 hover:bg-amberPastel-50'
                    : 'border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 hover:border-sand-300 dark:hover:border-slateSurface-500'
                }`}
              >
                {hasListo && (
                  <span className="absolute -top-1.5 -right-1.5 flex h-4 w-4">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amberPastel-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-4 w-4 bg-amberPastel-500" />
                  </span>
                )}

                <span className="text-sm sm:text-base font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                  Mesa {mesa.numero}
                </span>
                <span className="text-[11px] font-medium text-charcoal-500 dark:text-[#A8B0AB] mt-0.5">
                  {mesa.capacidad} pers.
                </span>

                {hasListo ? (
                  <span className="mt-2 rounded-full bg-amberPastel-200 dark:bg-amberPastel-900/60 px-2.5 py-0.5 text-[11px] font-bold text-amberPastel-900 dark:text-amberPastel-200">
                    ¡Listo!
                  </span>
                ) : hasCocinando ? (
                  <span className="mt-2 flex items-center space-x-1 rounded-full bg-sand-200 dark:bg-slateSurface-700 px-2.5 py-0.5 text-[11px] font-bold text-charcoal-800 dark:text-[#E2E6E3]">
                    <span className="h-1.5 w-1.5 rounded-full bg-amberPastel-500 animate-pulse" />
                    <span>Cocinando</span>
                  </span>
                ) : hasPendiente ? (
                  <span className="mt-2 rounded-full bg-sand-100 dark:bg-slateSurface-700 px-2.5 py-0.5 text-[11px] font-semibold text-charcoal-700 dark:text-[#D5DCD7]">
                    En cola
                  </span>
                ) : isEnPago ? (
                  <span className="mt-2 rounded-full bg-sage-100 dark:bg-sage-900/60 px-2.5 py-0.5 text-[11px] font-bold text-sage-800 dark:text-sage-300">
                    En pago
                  </span>
                ) : isOcupada ? (
                  <span className="mt-2 rounded-full bg-amberPastel-100 dark:bg-amberPastel-900/50 px-2.5 py-0.5 text-[11px] font-bold text-amberPastel-800 dark:text-amberPastel-300">
                    Ocupada
                  </span>
                ) : (
                  <span className="mt-2 rounded-full bg-sage-100 dark:bg-sage-900/40 px-2.5 py-0.5 text-[11px] font-semibold text-sage-800 dark:text-sage-300">
                    Libre
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Cuerpo Principal: Carta (Izquierda) + Gestión de Mesa y Comanda (Derecha) */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Catálogo de Carta */}
        <div className="lg:col-span-7 xl:col-span-8">
          {/* Barra de búsqueda y filtro de disponibilidad */}
          <div className="mb-3.5 flex flex-col sm:flex-row sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-charcoal-400 dark:text-[#8E9791]" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar ítem en la carta..."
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

            <div className="flex items-center rounded-xl bg-sand-100 dark:bg-slateSurface-700 p-1 border border-sand-200/80 dark:border-slateSurface-600 text-xs sm:text-sm font-semibold">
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
                  className={`flex-1 sm:flex-none min-h-[36px] rounded-lg px-3 py-1.5 transition-all whitespace-nowrap ${
                    disponibilidadFiltro === opt.id
                      ? 'bg-white dark:bg-slateSurface-800 text-sage-800 dark:text-sage-300 shadow-2xs'
                      : 'text-charcoal-600 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Categorías */}
          <div className="flex items-center space-x-2 overflow-x-auto pb-3 mb-4">
            <button
              onClick={() => setSelectedCategoriaId(null)}
              className={`min-h-[40px] rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap btn-action transition-all ${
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
                onClick={() => setSelectedCategoriaId(cat.id)}
                className={`min-h-[40px] rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap btn-action transition-all ${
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
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              {filteredPlatos.map((plato) => {
                const precioNum = Number(plato.precio).toFixed(2);
                const isAvailable = plato.activo;
                const enCarrito = cart.find((c) => c.plato.id === plato.id);

                return (
                  <div
                    key={plato.id}
                    className={`flex flex-col justify-between rounded-2xl border p-4 sm:p-5 transition-all shadow-2xs ${
                      isAvailable
                        ? enCarrito
                          ? 'border-sage-400 dark:border-sage-600 bg-white dark:bg-slateSurface-800 ring-1 ring-sage-400/40'
                          : 'border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 hover:border-sand-300 dark:hover:border-slateSurface-500'
                        : 'border-sand-200/60 dark:border-slateSurface-700 bg-sand-50/70 dark:bg-slateSurface-800/40 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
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

                    <div className="mt-4 flex items-center justify-between pt-3 border-t border-sand-100 dark:border-slateSurface-600 gap-2">
                      <div className="flex items-center space-x-2 min-w-0">
                        <span className="text-xs font-medium text-charcoal-500 dark:text-[#A8B0AB] truncate">
                          {plato.categoria?.nombre || 'Carta General'}
                        </span>
                        {enCarrito && (
                          <span className="rounded-md bg-sage-100 dark:bg-sage-900/60 px-2 py-0.5 text-[11px] font-bold text-sage-800 dark:text-sage-300 whitespace-nowrap">
                            {enCarrito.cantidad} en orden
                          </span>
                        )}
                      </div>
                      {isAvailable ? (
                        <button
                          onClick={() => addToCart(plato)}
                          className="min-h-[38px] shrink-0 flex items-center space-x-1.5 rounded-xl bg-sage-50 dark:bg-sage-900/40 px-4 py-1.5 text-xs sm:text-sm font-semibold text-sage-800 dark:text-sage-300 hover:bg-sage-100 dark:hover:bg-sage-900/60 border border-sage-200 dark:border-sage-700/50 btn-action transition-all"
                        >
                          <Plus className="h-4 w-4" />
                          <span>Agregar</span>
                        </button>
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
        </div>

        {/* 3. Panel Lateral: Estado de Mesa, Cocinando, Listo y Comanda Activa */}
        <div id="panel-comanda" className="lg:col-span-5 xl:col-span-4 space-y-4">
          {/* Card de Estado de Mesa y Cuenta */}
          <div className="rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                  Mesa #{selectedMesa?.numero}
                </h3>
                <p className="text-xs sm:text-sm text-charcoal-600 dark:text-[#A8B0AB] mt-0.5">
                  {selectedMesa?.estado === 'EN_PAGO'
                    ? 'Cuenta solicitada (En pago)'
                    : isMesaActualOcupada
                    ? 'Comensales en mesa (Ocupada)'
                    : 'Mesa desocupada (Disponible)'}
                </p>
              </div>

              {!isMesaActualOcupada && (
                <span className="rounded-xl bg-sage-50 dark:bg-sage-900/40 px-3.5 py-1.5 text-xs sm:text-sm font-semibold text-sage-700 dark:text-sage-300 border border-sage-200 dark:border-sage-700/50">
                  Disponible
                </span>
              )}
            </div>

            {isMesaActualOcupada && (
              <div className="mt-4 pt-3.5 border-t border-sand-100 dark:border-slateSurface-600 space-y-2.5">
                {pedidosMesaActual.length > 0 && (
                  <div className="space-y-1.5">
                    <button
                      onClick={() => setShowCuentaModal(true)}
                      disabled={!puedeGenerarCuenta}
                      className="min-h-[44px] w-full flex items-center justify-center space-x-2 rounded-xl bg-sage-600 hover:bg-sage-700 dark:bg-sage-600 dark:hover:bg-sage-500 px-4 py-2.5 text-xs sm:text-sm font-bold text-white disabled:bg-sand-200 dark:disabled:bg-slateSurface-700 disabled:text-charcoal-500 dark:disabled:text-[#8E9791] disabled:cursor-not-allowed btn-action shadow-xs transition-all"
                    >
                      <Receipt className="h-4 w-4" />
                      <span>Generar Cuenta (S/ {totalCuentaMesaActual.toFixed(2)})</span>
                    </button>
                    {!puedeGenerarCuenta && (
                      <p className="text-[11px] text-center text-charcoal-500 dark:text-[#A8B0AB]">
                        Disponible cuando todos los ítems estén entregados en mesa
                      </p>
                    )}
                  </div>
                )}

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setShowExcepcionModal(true)}
                    className="inline-flex items-center space-x-1 text-xs font-medium text-charcoal-500 dark:text-[#A8B0AB] hover:text-terracotta-600 dark:hover:text-terracotta-300 transition-colors py-1"
                  >
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Liberar por excepción</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Card de consumo ya servido en mesa */}
          {pedidosEntregadosMesaActual.length > 0 && (
            <div className="rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-5 shadow-2xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-sand-100 dark:border-slateSurface-600">
                <h3 className="text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                  Consumo Servido en Mesa
                </h3>
                <span className="rounded-full bg-sage-100 dark:bg-sage-900/60 px-2.5 py-0.5 text-xs font-bold text-sage-800 dark:text-sage-300">
                  Entregado
                </span>
              </div>
              <div className="mt-3 space-y-2">
                {pedidosEntregadosMesaActual.map((p) => (
                  <div
                    key={p.id}
                    className="text-xs sm:text-sm flex justify-between text-charcoal-800 dark:text-[#E2E6E3]"
                  >
                    <span>
                      Comanda #{p.id} ({p.detalles?.length || 0} ítems)
                    </span>
                    <span className="font-bold tabular-nums">
                      S/ {Number(p.total).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Card si la mesa tiene platos listos para servir */}
          {pedidosListosMesaActual.length > 0 && (
            <div className="rounded-2xl border border-amberPastel-300 dark:border-amberPastel-600/60 bg-amberPastel-50/90 dark:bg-amberPastel-900/25 p-5 shadow-xs animate-feedback">
              <div className="flex items-center space-x-2 text-amberPastel-900 dark:text-amberPastel-200">
                <BellRing className="h-5 w-5 animate-pulse text-amberPastel-700 dark:text-amberPastel-300" />
                <h3 className="text-sm sm:text-base font-bold">
                  ¡Listo para entregar en Mesa #{selectedMesa?.numero}!
                </h3>
              </div>

              <div className="mt-3.5 space-y-2.5">
                {pedidosListosMesaActual.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-amberPastel-200 dark:border-amberPastel-700/40 bg-white dark:bg-slateSurface-800 p-3.5 shadow-2xs"
                  >
                    <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                      <span>Comanda #{p.id}</span>
                      <span className="rounded-full bg-amberPastel-100 dark:bg-amberPastel-900/50 px-3 py-1 text-xs font-semibold text-amberPastel-800 dark:text-amberPastel-200">
                        Lista para servir
                      </span>
                    </div>

                    <ul className="mt-2.5 space-y-1.5 text-xs sm:text-sm text-charcoal-800 dark:text-[#E2E6E3]">
                      {p.detalles?.map((det, idx) => (
                        <li key={idx} className="flex justify-between items-start">
                          <span className="font-medium">
                            {det.cantidad}x {det.plato?.nombre}
                          </span>
                          {det.notasPersonalizadas && (
                            <span className="text-xs italic text-charcoal-500 dark:text-[#A8B0AB] ml-2">
                              ({det.notasPersonalizadas})
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>

                    <button
                      onClick={() => handleConfirmDelivery(p.id)}
                      disabled={deliveringId === p.id}
                      className="mt-3.5 min-h-[44px] flex w-full items-center justify-center space-x-2 rounded-xl bg-sage-600 hover:bg-sage-700 py-2.5 text-xs sm:text-sm font-semibold text-white disabled:opacity-50 btn-action shadow-xs transition-all"
                    >
                      <Check className="h-4 w-4" />
                      <span>
                        {deliveringId === p.id
                          ? 'Marcando entrega...'
                          : 'Confirmar Entrega a Comensales'}
                      </span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Card si la mesa tiene comandas en preparación en cocina */}
          {pedidosCocinandoMesaActual.length > 0 && (
            <div className="rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-5 shadow-2xs">
              <div className="flex items-center justify-between pb-2.5 border-b border-sand-100 dark:border-slateSurface-600">
                <h3 className="text-sm sm:text-base font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                  En Cocina
                </h3>
                <span className="rounded-full bg-sand-100 dark:bg-slateSurface-700 px-3 py-1 text-xs font-semibold text-charcoal-800 dark:text-[#E2E6E3]">
                  En curso
                </span>
              </div>

              <div className="mt-3.5 space-y-2.5">
                {pedidosCocinandoMesaActual.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-xl border border-sand-100 dark:border-slateSurface-600 bg-sand-50/60 dark:bg-slateSurface-700/60 p-3 text-xs sm:text-sm"
                  >
                    <div className="flex justify-between items-center font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                      <span>Comanda #{p.id}</span>
                      <span className="flex items-center space-x-1.5 text-xs font-medium text-charcoal-600 dark:text-[#B4BCB7]">
                        <Clock className="h-3.5 w-3.5" />
                        <span>{p.estado === 'PENDIENTE' ? 'En cola' : 'Preparando'}</span>
                      </span>
                    </div>

                    <ul className="mt-2 space-y-1 text-charcoal-800 dark:text-[#E2E6E3]">
                      {p.detalles?.map((det, idx) => (
                        <li key={idx} className="flex justify-between items-start text-xs sm:text-sm">
                          <span className="font-medium">
                            {det.cantidad}x {det.plato?.nombre}
                          </span>
                          {det.notasPersonalizadas && (
                            <span className="text-xs italic text-charcoal-500 dark:text-[#A8B0AB] ml-2">
                              ({det.notasPersonalizadas})
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Formulario de Nueva Comanda */}
          <div className="sticky top-24 rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-5 sm:p-6 shadow-xs">
            <div className="flex items-center justify-between pb-3.5 border-b border-sand-100 dark:border-slateSurface-600">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                  Tomar Comanda
                </h3>
                <p className="text-xs sm:text-sm text-charcoal-500 dark:text-[#A8B0AB] mt-0.5">
                  Mesa #{selectedMesa?.numero}
                </p>
              </div>
              <span className="rounded-full bg-sand-100 dark:bg-slateSurface-700 px-3 py-1 text-xs font-semibold text-charcoal-700 dark:text-[#E2E6E3]">
                {cart.length} {cart.length === 1 ? 'ítem' : 'ítems'}
              </span>
            </div>

            {/* Lista de ítems en carrito */}
            <div className="mt-4 max-h-[320px] space-y-3 overflow-y-auto pr-1">
              {cart.length === 0 ? (
                <div className="py-10 text-center text-xs sm:text-sm text-charcoal-500 dark:text-[#A8B0AB]">
                  Seleccione ítems de la carta para añadirlos a la comanda
                </div>
              ) : (
                cart.map((item) => (
                  <div
                    key={item.plato.id}
                    className="rounded-xl border border-sand-100 dark:border-slateSurface-600 bg-sand-50/70 dark:bg-slateSurface-700/70 p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-charcoal-900 dark:text-[#F0F2EF]">
                        {item.plato.nombre}
                      </span>
                      <span className="text-xs sm:text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums whitespace-nowrap">
                        S/ {(Number(item.plato.precio) * item.cantidad).toFixed(2)}
                      </span>
                    </div>

                    {/* Notas personalizadas */}
                    <input
                      type="text"
                      value={item.notas}
                      onChange={(e) => updateNotes(item.plato.id, e.target.value)}
                      placeholder="Nota de preparación (ej. sin azúcar)..."
                      className="mt-2.5 w-full min-h-[38px] rounded-lg border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 px-3 py-1.5 text-xs text-charcoal-800 dark:text-[#F0F2EF] placeholder:text-charcoal-400 dark:placeholder:text-[#8E9791] focus:border-sage-500 focus:outline-none"
                    />

                    {/* Controles táctiles de cantidad */}
                    <div className="mt-3 flex items-center justify-between">
                      <div className="flex items-center space-x-2">
                        <button
                          onClick={() => updateQuantity(item.plato.id, -1)}
                          aria-label="Disminuir cantidad"
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 text-charcoal-700 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action transition-all"
                        >
                          <Minus className="h-4 w-4" />
                        </button>
                        <span className="w-8 text-center text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums">
                          {item.cantidad}
                        </span>
                        <button
                          onClick={() => updateQuantity(item.plato.id, 1)}
                          aria-label="Aumentar cantidad"
                          className="flex h-9 w-9 items-center justify-center rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 text-charcoal-700 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action transition-all"
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>

                      <button
                        onClick={() => removeFromCart(item.plato.id)}
                        aria-label="Quitar ítem"
                        className="rounded-lg p-2 text-charcoal-400 dark:text-[#8E9791] hover:text-terracotta-600 dark:hover:text-terracotta-300 btn-action transition-all"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Resumen de Total */}
            <div className="mt-5 pt-4 border-t border-sand-100 dark:border-slateSurface-600 space-y-2.5">
              <div className="flex items-center justify-between text-xs sm:text-sm text-charcoal-600 dark:text-[#A8B0AB]">
                <span>Subtotal</span>
                <span className="font-medium tabular-nums">S/ {total.toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between text-base sm:text-lg font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                <span>Total</span>
                <span className="text-sage-700 dark:text-sage-300 tabular-nums">
                  S/ {total.toFixed(2)}
                </span>
              </div>

              <button
                onClick={handleConfirmOrder}
                disabled={cart.length === 0 || isSubmitting}
                className="mt-3.5 min-h-[48px] flex w-full items-center justify-center space-x-2 rounded-xl bg-sage-600 hover:bg-sage-700 dark:bg-sage-600 dark:hover:bg-sage-500 py-3 text-sm sm:text-base font-bold text-white disabled:opacity-40 btn-action shadow-xs transition-all"
              >
                <Send className="h-4 w-4" />
                <span>
                  {isSubmitting ? 'Enviando a cocina...' : 'Confirmar y Enviar a Cocina'}
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Barra Flotante Inferior en Móviles/Tablets cuando hay ítems en la orden */}
      {totalCartItems > 0 && (
        <div className="lg:hidden fixed bottom-4 inset-x-4 z-20 animate-feedback">
          <button
            type="button"
            onClick={scrollToComanda}
            className="w-full min-h-[50px] flex items-center justify-between rounded-2xl bg-sage-700 dark:bg-sage-600 px-5 py-3 text-white shadow-xl ring-1 ring-white/15 btn-action"
          >
            <div className="flex items-center space-x-2.5">
              <ShoppingBag className="h-4 w-4" />
              <span className="text-sm font-bold">
                Ver Comanda ({totalCartItems} {totalCartItems === 1 ? 'ítem' : 'ítems'})
              </span>
            </div>
            <span className="text-sm font-extrabold tabular-nums">S/ {total.toFixed(2)}</span>
          </button>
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
