'use client';

import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Mesa,
  Pedido,
  Comprobante,
  TipoComprobante,
  MetodoPago,
  ResumenCajaDiario,
} from '@/types';
import {
  Receipt,
  CreditCard,
  Banknote,
  QrCode,
  CheckCircle2,
  Printer,
  FileText,
  DollarSign,
  RefreshCw,
  X,
} from 'lucide-react';
import { api } from '@/lib/api';
import { soundManager } from '@/lib/audio';

interface CheckoutViewProps {
  mesas: Mesa[];
  pedidos: Pedido[];
  currentUserId?: number;
  onCobroCompletado: () => void;
  showToast: (msg: string, type?: 'success' | 'alert' | 'error') => void;
}

export const CheckoutView: React.FC<CheckoutViewProps> = ({
  mesas,
  pedidos,
  currentUserId,
  onCobroCompletado,
  showToast,
}) => {
  const [activeTab, setActiveTab] = useState<'pendientes' | 'arqueo'>('pendientes');
  const [selectedMesa, setSelectedMesa] = useState<Mesa | null>(null);
  const [comprobantes, setComprobantes] = useState<Comprobante[]>([]);
  const [resumenDiario, setResumenDiario] = useState<ResumenCajaDiario | null>(null);
  const [loadingData, setLoadingData] = useState(false);

  const [showCobroModal, setShowCobroModal] = useState(false);
  const [showVerCuentaModal, setShowVerCuentaModal] = useState(false);
  const [tipoComprobante, setTipoComprobante] = useState<TipoComprobante>('BOLETA');
  const [clienteNombre, setClienteNombre] = useState('');
  const [clienteDocumento, setClienteDocumento] = useState('');
  const [metodoPago, setMetodoPago] = useState<MetodoPago>('EFECTIVO');
  const [montoRecibido, setMontoRecibido] = useState<string>('');
  const [referenciaPago, setReferenciaPago] = useState('');
  const [mostrarCamposCliente, setMostrarCamposCliente] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [ticketParaVer, setTicketParaVer] = useState<Comprobante | null>(null);

  const loadHistorial = useCallback(async () => {
    setLoadingData(true);
    try {
      const [resComprobantes, resResumen] = await Promise.allSettled([
        api.getComprobantes(),
        api.getResumenCajaDiario(),
      ]);

      if (resComprobantes.status === 'fulfilled') {
        setComprobantes(resComprobantes.value);
      }
      if (resResumen.status === 'fulfilled') {
        setResumenDiario(resResumen.value);
      }
    } catch (err: any) {
      console.error('Error cargando historial de caja:', err);
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    loadHistorial();
  }, [loadHistorial]);

  const mesasConCuentaActiva = useMemo(() => {
    return mesas
      .map((mesa) => {
        const pedidosMesa = pedidos.filter(
          (p) => p.mesaId === mesa.id && p.estado !== 'PAGADO' && p.estado !== 'CANCELADO'
        );
        const totalPendiente = pedidosMesa.reduce((acc, p) => acc + Number(p.total), 0);
        return {
          ...mesa,
          pedidosActivos: pedidosMesa,
          totalPendiente,
        };
      })
      .filter((m) => m.estado === 'EN_PAGO');
  }, [mesas, pedidos]);

  const mesaSeleccionadaActual = useMemo(() => {
    if (!selectedMesa) return null;
    return mesasConCuentaActiva.find((m) => m.id === selectedMesa.id) || null;
  }, [selectedMesa, mesasConCuentaActiva]);

  const pedidosActivosMesa = useMemo(() => {
    return mesaSeleccionadaActual?.pedidosActivos || [];
  }, [mesaSeleccionadaActual]);

  const pedidoActivoMesa = useMemo(() => {
    return pedidosActivosMesa[0] || null;
  }, [pedidosActivosMesa]);

  const totalCuentaMesa = useMemo(() => {
    return Number(
      pedidosActivosMesa.reduce((acc, p) => acc + Number(p.total), 0).toFixed(2)
    );
  }, [pedidosActivosMesa]);

  const detallesCuentaMesa = useMemo(() => {
    return pedidosActivosMesa.flatMap((p) => p.detalles || []);
  }, [pedidosActivosMesa]);

  // calculo de base imponible e igv 18%
  const calculosPrecuenta = useMemo(() => {
    if (pedidosActivosMesa.length === 0) return { subtotal: 0, igv: 0, total: 0 };
    const total = totalCuentaMesa;
    const subtotal = Number((total / 1.18).toFixed(2));
    const igv = Number((total - subtotal).toFixed(2));
    return { subtotal, igv, total };
  }, [pedidosActivosMesa.length, totalCuentaMesa]);

  const vueltoCalculado = useMemo(() => {
    if (metodoPago !== 'EFECTIVO' || !montoRecibido || pedidosActivosMesa.length === 0) return 0;
    const recibido = parseFloat(montoRecibido);
    const total = totalCuentaMesa;
    if (isNaN(recibido) || recibido < total) return 0;
    return Number((recibido - total).toFixed(2));
  }, [metodoPago, montoRecibido, pedidosActivosMesa.length, totalCuentaMesa]);

  // denominaciones de efectivo rapido
  const quickCashOptions = useMemo(() => {
    if (pedidosActivosMesa.length === 0) return [];
    const total = totalCuentaMesa;
    const list: number[] = [total];

    const roundTen = Math.ceil(total / 10) * 10;
    if (roundTen > total && !list.includes(roundTen)) {
      list.push(roundTen);
    }

    [50, 100, 200].forEach((bill) => {
      if (bill > total && !list.includes(bill)) {
        list.push(bill);
      }
    });

    return list.slice(0, 4);
  }, [pedidosActivosMesa.length, totalCuentaMesa]);

  const handleIniciarCobro = (mesa: Mesa) => {
    setSelectedMesa(mesa);
    const peds = pedidos.filter(
      (p) => p.mesaId === mesa.id && p.estado !== 'PAGADO' && p.estado !== 'CANCELADO'
    );
    if (peds.length === 0) {
      showToast('No se encontró un pedido activo en esta mesa', 'alert');
      return;
    }
    const totalMesa = peds.reduce((acc, p) => acc + Number(p.total), 0);
    setTipoComprobante('BOLETA');
    setClienteNombre('');
    setClienteDocumento('');
    setMetodoPago('EFECTIVO');
    setMontoRecibido(String(totalMesa.toFixed(2)));
    setReferenciaPago('');
    setMostrarCamposCliente(false);
    setShowCobroModal(true);
  };

  const handleConfirmarCobro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pedidoActivoMesa || pedidosActivosMesa.length === 0) return;

    if (tipoComprobante === 'FACTURA' && (!clienteDocumento || clienteDocumento.length !== 11)) {
      showToast('La factura requiere un número de RUC válido de 11 dígitos', 'alert');
      return;
    }

    if (metodoPago === 'EFECTIVO') {
      const recibido = parseFloat(montoRecibido);
      if (isNaN(recibido) || recibido < totalCuentaMesa) {
        showToast('El monto recibido en efectivo no puede ser menor al total', 'alert');
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const res = await api.emitirComprobante({
        pedidoId: pedidoActivoMesa.id,
        pedidoIds: pedidosActivosMesa.map((p) => p.id),
        cajeroId: currentUserId,
        tipo: tipoComprobante,
        clienteNombre:
          clienteNombre.trim() ||
          (tipoComprobante === 'FACTURA' ? 'Empresa Cliente' : 'Clientes Varios'),
        clienteDocumento: clienteDocumento.trim() || undefined,
        pagos: [
          {
            metodoPago,
            monto: totalCuentaMesa,
            montoRecibido: metodoPago === 'EFECTIVO' ? parseFloat(montoRecibido) : undefined,
            vuelto: metodoPago === 'EFECTIVO' ? vueltoCalculado : undefined,
            referencia: referenciaPago.trim() || undefined,
          },
        ],
      });

      soundManager.playActionComplete();
      showToast(
        `${res.comprobante.tipo} ${res.comprobante.serie}-${String(res.comprobante.numeroCorrelativo).padStart(6, '0')} emitida. Mesa #${selectedMesa?.numero} liberada.`,
        'success'
      );

      setShowCobroModal(false);
      setTicketParaVer({
        ...res.comprobante,
        pedido: res.comprobante.pedido || {
          ...pedidoActivoMesa,
          detalles: detallesCuentaMesa,
          mesa: selectedMesa || pedidoActivoMesa.mesa,
        },
      });
      setSelectedMesa(null);
      onCobroCompletado();
      loadHistorial();
    } catch (err: any) {
      showToast(err.message || 'Error al procesar el cobro', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
      {/* Encabezado y Sub-navegación de Caja */}
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-sand-200 dark:border-slateSurface-600 pb-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab('pendientes')}
            className={`min-h-[42px] flex items-center space-x-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold btn-action transition-all ${
              activeTab === 'pendientes'
                ? 'bg-sage-600 text-white shadow-xs'
                : 'bg-white dark:bg-slateSurface-800 text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-100 dark:hover:bg-slateSurface-700 border border-sand-200 dark:border-slateSurface-600'
            }`}
          >
            <Receipt className="h-4 w-4" />
            <span>Cuentas por Cobrar ({mesasConCuentaActiva.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('arqueo')}
            className={`min-h-[42px] flex items-center space-x-2 rounded-xl px-4 py-2 text-xs sm:text-sm font-semibold btn-action transition-all ${
              activeTab === 'arqueo'
                ? 'bg-sage-600 text-white shadow-xs'
                : 'bg-white dark:bg-slateSurface-800 text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-100 dark:hover:bg-slateSurface-700 border border-sand-200 dark:border-slateSurface-600'
            }`}
          >
            <DollarSign className="h-4 w-4" />
            <span>Arqueo de Caja</span>
          </button>
        </div>

        <button
          onClick={loadHistorial}
          disabled={loadingData}
          className="self-start sm:self-auto min-h-[38px] inline-flex items-center space-x-1.5 rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 px-3.5 py-1.5 text-xs font-semibold text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-50 dark:hover:bg-slateSurface-700 btn-action transition-all"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </button>
      </div>

      {/* Vista 1: Cuentas por Cobrar */}
      {activeTab === 'pendientes' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Listado de Mesas con Cuentas Pendientes */}
          <div className="lg:col-span-2">
            <h3 className="text-xs font-bold text-charcoal-600 dark:text-[#A8B0AB] uppercase tracking-wider mb-3">
              Mesas con Cuenta Activa
            </h3>

            {mesasConCuentaActiva.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800/60 p-10 text-center">
                <Receipt className="mx-auto h-9 w-9 text-charcoal-400 dark:text-[#8E9791]" />
                <p className="mt-3 text-sm font-semibold text-charcoal-800 dark:text-[#F0F2EF]">
                  No hay cuentas pendientes por cobrar
                </p>
                <p className="text-xs text-charcoal-500 dark:text-[#A8B0AB] mt-1">
                  Cuando el mesero genere la cuenta de una mesa, aparecerá aquí al instante.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                {mesasConCuentaActiva.map((mesa) => {
                  const isSelected = mesaSeleccionadaActual?.id === mesa.id;
                  const pedido = mesa.pedidosActivos[0];
                  const totalItemsMesa = mesa.pedidosActivos.reduce(
                    (acc, p) => acc + (p.detalles?.length || 0),
                    0
                  );
                  const etiquetasComandas = mesa.pedidosActivos
                    .map((p) => `#${p.id}`)
                    .join(', ');
                  return (
                    <div
                      key={mesa.id}
                      onClick={() => setSelectedMesa(mesa)}
                      className={`cursor-pointer rounded-2xl border p-4 sm:p-5 transition-all ${
                        isSelected
                          ? 'border-sage-500 dark:border-sage-400 bg-sage-50/50 dark:bg-sage-900/20 shadow-sm ring-1 ring-sage-500 dark:ring-sage-400'
                          : 'border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 hover:border-sand-300 dark:hover:border-slateSurface-500 hover:shadow-xs'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2.5">
                          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-sand-100 dark:bg-slateSurface-700 font-bold text-sm text-charcoal-900 dark:text-[#F0F2EF]">
                            #{mesa.numero}
                          </span>
                          <div>
                            <h4 className="text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                              Mesa {mesa.numero}
                            </h4>
                            <p className="text-xs text-charcoal-500 dark:text-[#A8B0AB]">
                              Capacidad: {mesa.capacidad} personas
                            </p>
                          </div>
                        </div>

                        <span className="rounded-full bg-sage-100 dark:bg-sage-900/60 px-2.5 py-0.5 text-[11px] font-bold text-sage-800 dark:text-sage-300 border border-sage-200 dark:border-sage-700/50">
                          Cuenta generada
                        </span>
                      </div>

                      {pedido ? (
                        <div className="mt-3.5 border-t border-sand-100 dark:border-slateSurface-600 pt-3">
                          <div className="flex items-center justify-between text-xs sm:text-sm">
                            <span className="text-charcoal-600 dark:text-[#B4BCB7]">
                              {mesa.pedidosActivos.length > 1
                                ? `Comandas ${etiquetasComandas}`
                                : `Comanda #${pedido.id}`}
                            </span>
                            <span className="font-bold text-sage-700 dark:text-sage-300 tabular-nums">
                              S/ {mesa.totalPendiente.toFixed(2)}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-charcoal-500 dark:text-[#A8B0AB] truncate">
                            Atendido por: {pedido.usuario?.nombre || 'Mesero'} ·{' '}
                            {totalItemsMesa} {totalItemsMesa === 1 ? 'ítem' : 'ítems'}
                          </p>
                          <div className="mt-3.5 flex space-x-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedMesa(mesa);
                                setShowVerCuentaModal(true);
                              }}
                              className="min-h-[40px] flex-1 rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 py-2 text-center text-xs font-semibold text-charcoal-800 dark:text-[#F0F2EF] hover:bg-sand-50 dark:hover:bg-slateSurface-600 btn-action"
                            >
                              Ver Cuenta
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleIniciarCobro(mesa);
                              }}
                              className="min-h-[40px] flex-1 rounded-xl bg-sage-700 hover:bg-sage-800 dark:bg-sage-600 dark:hover:bg-sage-500 py-2 text-center text-xs font-bold text-white shadow-xs btn-action transition-colors"
                            >
                              Cobrar
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 border-t border-sand-100 dark:border-slateSurface-600 pt-2 text-xs text-charcoal-500 dark:text-[#A8B0AB]">
                          Sin pedido registrado en sistema
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Panel Lateral: Detalle de Consumo */}
          <div className="lg:col-span-1">
            <div className="sticky top-24 rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-5 shadow-xs">
              <div className="flex items-center justify-between border-b border-sand-200 dark:border-slateSurface-600 pb-3.5">
                <div className="flex items-center space-x-2">
                  <Receipt className="h-4 w-4 text-sage-700 dark:text-sage-300" />
                  <h3 className="text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                    Cuenta
                  </h3>
                </div>
                {mesaSeleccionadaActual && (
                  <span className="rounded-lg bg-sand-100 dark:bg-slateSurface-700 px-2.5 py-0.5 text-xs font-bold text-charcoal-800 dark:text-[#F0F2EF]">
                    Mesa #{mesaSeleccionadaActual.numero}
                  </span>
                )}
              </div>

              {pedidoActivoMesa ? (
                <div className="mt-4 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between text-xs text-charcoal-500 dark:text-[#A8B0AB] mb-2.5">
                      <span>
                        {pedidosActivosMesa.length > 1
                          ? `Comandas ${pedidosActivosMesa.map((p) => `#${p.id}`).join(', ')}`
                          : `Comanda #${pedidoActivoMesa.id}`}
                      </span>
                      <span>
                        {new Date(pedidoActivoMesa.fechaCreacion).toLocaleTimeString([], {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    <div className="max-h-60 overflow-y-auto space-y-2.5 border-y border-sand-100 dark:border-slateSurface-600 py-3">
                      {detallesCuentaMesa.map((det, idx) => (
                        <div key={idx} className="flex justify-between text-xs sm:text-sm">
                          <div className="pr-2">
                            <span className="font-medium text-charcoal-900 dark:text-[#F0F2EF]">
                              {det.cantidad}x {det.plato?.nombre || 'Ítem'}
                            </span>
                            {det.notasPersonalizadas && (
                              <p className="text-[11px] text-charcoal-500 dark:text-[#A8B0AB] italic">
                                Nota: {det.notasPersonalizadas}
                              </p>
                            )}
                          </div>
                          <span className="font-semibold text-charcoal-800 dark:text-[#E2E6E3] whitespace-nowrap tabular-nums">
                            S/ {(det.cantidad * Number(det.precioUnitario)).toFixed(2)}
                          </span>
                        </div>
                      ))}
                    </div>

                    <div className="mt-3.5 space-y-1.5 text-xs text-charcoal-700 dark:text-[#B4BCB7]">
                      <div className="flex justify-between">
                        <span>Base Imponible (Subtotal):</span>
                        <span className="tabular-nums">S/ {calculosPrecuenta.subtotal.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>I.G.V. (18%):</span>
                        <span className="tabular-nums">S/ {calculosPrecuenta.igv.toFixed(2)}</span>
                      </div>
                      <div className="flex justify-between border-t border-sand-200 dark:border-slateSurface-600 pt-2.5 text-sm sm:text-base font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                        <span>Total a Pagar:</span>
                        <span className="text-sage-700 dark:text-sage-300 font-extrabold tabular-nums">
                          S/ {calculosPrecuenta.total.toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5">
                    <button
                      onClick={() => handleIniciarCobro(mesaSeleccionadaActual!)}
                      className="min-h-[46px] w-full flex items-center justify-center space-x-2 rounded-xl bg-sage-700 hover:bg-sage-800 dark:bg-sage-600 dark:hover:bg-sage-500 text-white px-4 py-2.5 text-xs sm:text-sm font-bold shadow-xs btn-action transition-colors"
                    >
                      <CreditCard className="h-4 w-4" />
                      <span>Cobrar Cuenta</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="py-10 text-center text-xs text-charcoal-500 dark:text-[#A8B0AB]">
                  Seleccione una mesa para ver su cuenta.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Vista 2: Arqueo de Caja */}
      {activeTab === 'arqueo' && (
        <div className="space-y-6">
          {/* Tarjetas KPI de Arqueo Diario */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-4 sm:p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-charcoal-600 dark:text-[#A8B0AB]">
                  Total Recaudado Hoy
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sage-50 dark:bg-sage-900/50 text-sage-700 dark:text-sage-300">
                  <DollarSign className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2.5 text-2xl font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums">
                S/ {resumenDiario ? resumenDiario.totalRecaudado.toFixed(2) : '0.00'}
              </p>
              <p className="text-xs text-charcoal-500 dark:text-[#A8B0AB] mt-1">
                {resumenDiario?.totalComprobantes || 0} comprobantes emitidos
              </p>
            </div>

            <div className="rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-4 sm:p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-charcoal-600 dark:text-[#A8B0AB]">
                  Efectivo en Caja
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sand-100 dark:bg-slateSurface-700 text-charcoal-700 dark:text-[#D5DCD7]">
                  <Banknote className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2.5 text-2xl font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums">
                S/{' '}
                {resumenDiario?.desgloseMetodos?.EFECTIVO
                  ? resumenDiario.desgloseMetodos.EFECTIVO.toFixed(2)
                  : '0.00'}
              </p>
              <p className="text-xs text-charcoal-500 dark:text-[#A8B0AB] mt-1">
                Efectivo neto para arqueo físico
              </p>
            </div>

            <div className="rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-4 sm:p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-charcoal-600 dark:text-[#A8B0AB]">
                  Pagos Digitales (POS / QR)
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amberPastel-50 dark:bg-amberPastel-900/40 text-amberPastel-700 dark:text-amberPastel-300">
                  <CreditCard className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2.5 text-2xl font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums">
                S/{' '}
                {(
                  (resumenDiario?.desgloseMetodos?.TARJETA || 0) +
                  (resumenDiario?.desgloseMetodos?.YAPE || 0) +
                  (resumenDiario?.desgloseMetodos?.PLIN || 0)
                ).toFixed(2)}
              </p>
              <p className="text-xs text-charcoal-500 dark:text-[#A8B0AB] mt-1">
                POS: S/ {resumenDiario?.desgloseMetodos?.TARJETA || 0} · Yape/Plin: S/{' '}
                {(resumenDiario?.desgloseMetodos?.YAPE || 0) +
                  (resumenDiario?.desgloseMetodos?.PLIN || 0)}
              </p>
            </div>

            <div className="rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-4 sm:p-5 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-charcoal-600 dark:text-[#A8B0AB]">
                  Boletas vs Facturas
                </span>
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-sand-100 dark:bg-slateSurface-700 text-charcoal-700 dark:text-[#D5DCD7]">
                  <FileText className="h-4 w-4" />
                </span>
              </div>
              <p className="mt-2.5 text-2xl font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums">
                {resumenDiario?.totalBoletas || 0} B / {resumenDiario?.totalFacturas || 0} F
              </p>
              <p className="text-xs text-charcoal-500 dark:text-[#A8B0AB] mt-1">
                Series B001 y F001 activas
              </p>
            </div>
          </div>

          {/* Historial de Ítems / Comidas Vendidas Hoy */}
          <div className="rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 shadow-xs overflow-hidden">
            <div className="flex items-center justify-between border-b border-sand-200 dark:border-slateSurface-600 px-5 py-3.5">
              <h3 className="text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                Historial de Ítems Vendidos Hoy (Carta)
              </h3>
              <span className="text-xs font-medium text-charcoal-500 dark:text-[#A8B0AB]">
                {resumenDiario?.itemsVendidos?.reduce((sum, item) => sum + item.cantidad, 0) || 0}{' '}
                unidades totales
              </span>
            </div>

            {!resumenDiario?.itemsVendidos || resumenDiario.itemsVendidos.length === 0 ? (
              <div className="p-8 text-center text-xs text-charcoal-500 dark:text-[#A8B0AB]">
                Aún no se registran ítems vendidos en el día de hoy.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-sand-50 dark:bg-slateSurface-700 border-b border-sand-200 dark:border-slateSurface-600 text-charcoal-600 dark:text-[#B4BCB7] font-semibold">
                    <tr>
                      <th className="px-5 py-3">Ítem de Carta</th>
                      <th className="px-5 py-3">Categoría</th>
                      <th className="px-5 py-3 text-center">Cantidad Vendida</th>
                      <th className="px-5 py-3 text-right">Total Recaudado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-100 dark:divide-slateSurface-600">
                    {resumenDiario.itemsVendidos.map((item) => (
                      <tr
                        key={item.platoId}
                        className="hover:bg-sand-50/60 dark:hover:bg-slateSurface-700/40"
                      >
                        <td className="px-5 py-3 font-semibold text-charcoal-900 dark:text-[#F0F2EF]">
                          {item.nombre}
                        </td>
                        <td className="px-5 py-3 text-charcoal-600 dark:text-[#A8B0AB]">
                          {item.categoria}
                        </td>
                        <td className="px-5 py-3 text-center">
                          <span className="inline-block rounded-full bg-sage-100 dark:bg-sage-900/60 px-3 py-0.5 text-xs font-bold text-sage-800 dark:text-sage-300 tabular-nums">
                            {item.cantidad} uds.
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums">
                          S/ {Number(item.recaudado).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Tabla de Comprobantes Emitidos */}
          <div className="rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 shadow-xs overflow-hidden">
            <div className="flex items-center justify-between border-b border-sand-200 dark:border-slateSurface-600 px-5 py-3.5">
              <h3 className="text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                Registro de Comprobantes Emitidos (Libro de Ventas)
              </h3>
              <span className="text-xs font-medium text-charcoal-500 dark:text-[#A8B0AB]">
                Total registros: {comprobantes.length}
              </span>
            </div>

            {loadingData ? (
              <div className="p-8 text-center text-xs text-charcoal-500 dark:text-[#A8B0AB]">
                Cargando comprobantes...
              </div>
            ) : comprobantes.length === 0 ? (
              <div className="p-8 text-center text-xs text-charcoal-500 dark:text-[#A8B0AB]">
                No se han emitido comprobantes aún. Realice el cobro de una mesa para generar la
                primera boleta o factura.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-sand-50 dark:bg-slateSurface-700 border-b border-sand-200 dark:border-slateSurface-600 text-charcoal-600 dark:text-[#B4BCB7] font-semibold">
                    <tr>
                      <th className="px-4 py-3">Comprobante</th>
                      <th className="px-4 py-3">Cliente</th>
                      <th className="px-4 py-3">Mesa / Comanda</th>
                      <th className="px-4 py-3">Medio de Pago</th>
                      <th className="px-4 py-3">Subtotal</th>
                      <th className="px-4 py-3">IGV (18%)</th>
                      <th className="px-4 py-3">Total</th>
                      <th className="px-4 py-3">Fecha / Hora</th>
                      <th className="px-4 py-3 text-center">Acciones</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-100 dark:divide-slateSurface-600">
                    {comprobantes.map((c) => (
                      <tr
                        key={c.id}
                        className="hover:bg-sand-50/60 dark:hover:bg-slateSurface-700/40"
                      >
                        <td className="px-4 py-3 font-semibold text-charcoal-900 dark:text-[#F0F2EF] whitespace-nowrap tabular-nums">
                          {c.serie}-{String(c.numeroCorrelativo).padStart(6, '0')}
                          <span
                            className={`ml-2 inline-block rounded px-1.5 py-0.5 text-[10px] font-bold ${
                              c.tipo === 'FACTURA'
                                ? 'bg-amberPastel-100 dark:bg-amberPastel-900/50 text-amberPastel-800 dark:text-amberPastel-300'
                                : 'bg-sage-100 dark:bg-sage-900/60 text-sage-800 dark:text-sage-300'
                            }`}
                          >
                            {c.tipo}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-charcoal-800 dark:text-[#E2E6E3]">
                          <div>{c.clienteNombre || 'Clientes Varios'}</div>
                          {c.clienteDocumento && (
                            <div className="text-[10px] text-charcoal-500 dark:text-[#A8B0AB]">
                              Doc: {c.clienteDocumento}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-charcoal-700 dark:text-[#B4BCB7] whitespace-nowrap">
                          Mesa #{c.pedido?.mesa?.numero || '-'} (Ped #{c.pedidoId})
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {c.pagos?.map((p, idx) => (
                            <span
                              key={idx}
                              className="inline-block rounded bg-sand-100 dark:bg-slateSurface-700 px-2 py-0.5 text-[10px] font-semibold text-charcoal-800 dark:text-[#E2E6E3] mr-1"
                            >
                              {p.metodoPago} (S/ {Number(p.monto).toFixed(2)})
                            </span>
                          ))}
                        </td>
                        <td className="px-4 py-3 text-charcoal-700 dark:text-[#B4BCB7] tabular-nums">
                          S/ {Number(c.subtotal).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-charcoal-700 dark:text-[#B4BCB7] tabular-nums">
                          S/ {Number(c.igv).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 font-bold text-sage-700 dark:text-sage-300 whitespace-nowrap tabular-nums">
                          S/ {Number(c.total).toFixed(2)}
                        </td>
                        <td className="px-4 py-3 text-charcoal-500 dark:text-[#A8B0AB] whitespace-nowrap">
                          {new Date(c.fechaEmision).toLocaleString([], {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })}
                        </td>
                        <td className="px-4 py-3 text-center whitespace-nowrap">
                          <button
                            onClick={() => setTicketParaVer(c)}
                            className="inline-flex items-center space-x-1 rounded-lg border border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 px-3 py-1.5 text-[11px] font-semibold text-charcoal-800 dark:text-[#F0F2EF] hover:bg-sand-50 dark:hover:bg-slateSurface-600"
                          >
                            <Printer className="h-3.5 w-3.5 text-charcoal-600 dark:text-[#B4BCB7]" />
                            <span>Ver Ticket</span>
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Ver Cuenta previa desde Caja */}
      {showVerCuentaModal && selectedMesa && pedidoActivoMesa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-900/50 p-4 backdrop-blur-xs">
          <div className="printable-ticket w-full max-w-sm rounded-2xl bg-white dark:bg-slateSurface-800 p-6 shadow-2xl border border-sand-200 dark:border-slateSurface-600 font-mono text-xs">
            <div className="no-print print:hidden flex justify-end">
              <button
                type="button"
                onClick={() => setShowVerCuentaModal(false)}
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
                CUENTA · PENDIENTE DE COBRO
              </div>
              <p className="mt-1 text-[10px] font-semibold text-charcoal-600 dark:text-[#A8B0AB]">
                NO VÁLIDO COMO COMPROBANTE DE PAGO
              </p>
            </div>

            <div className="py-2.5 border-b border-dashed border-sand-300 dark:border-slateSurface-600 space-y-1 text-[11px] text-charcoal-800 dark:text-[#E2E6E3]">
              <div className="flex justify-between">
                <span className="font-bold">Mesa: #{selectedMesa.numero}</span>
                <span>
                  {new Date(pedidoActivoMesa.fechaCreacion).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </span>
              </div>
              <p>
                {pedidosActivosMesa.length > 1
                  ? `Comandas: ${pedidosActivosMesa.map((p) => `#${p.id}`).join(', ')}`
                  : `Comanda #${pedidoActivoMesa.id}`}
              </p>
              <p>Atendido por: {pedidoActivoMesa.usuario?.nombre || 'Mesero'}</p>
            </div>

            <div className="py-2.5 max-h-56 print:max-h-none overflow-y-auto print:overflow-visible space-y-1.5 border-b border-dashed border-sand-300 dark:border-slateSurface-600 text-[11px]">
              {detallesCuentaMesa.map((det, idx) => (
                <div
                  key={idx}
                  className="flex justify-between text-charcoal-800 dark:text-[#E2E6E3]"
                >
                  <div className="pr-2">
                    <span>
                      {det.cantidad}x {det.plato?.nombre || 'Ítem'}
                    </span>
                    {det.notasPersonalizadas && (
                      <p className="text-[10px] text-charcoal-500 dark:text-[#A8B0AB] italic">
                        Nota: {det.notasPersonalizadas}
                      </p>
                    )}
                  </div>
                  <span className="font-semibold whitespace-nowrap tabular-nums">
                    S/ {(det.cantidad * Number(det.precioUnitario)).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="py-2.5 border-b border-dashed border-sand-300 dark:border-slateSurface-600 space-y-1 text-[11px] text-charcoal-800 dark:text-[#E2E6E3]">
              <div className="flex justify-between">
                <span>SUBTOTAL (BASE):</span>
                <span className="tabular-nums">S/ {calculosPrecuenta.subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>I.G.V. (18%):</span>
                <span className="tabular-nums">S/ {calculosPrecuenta.igv.toFixed(2)}</span>
              </div>
              <div className="flex justify-between pt-1 text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                <span>TOTAL A PAGAR:</span>
                <span className="text-sage-700 dark:text-sage-300 tabular-nums">
                  S/ {calculosPrecuenta.total.toFixed(2)}
                </span>
              </div>
            </div>

            <div className="no-print print:hidden mt-4 flex flex-col space-y-2 font-sans">
              <button
                type="button"
                onClick={() => {
                  setShowVerCuentaModal(false);
                  handleIniciarCobro(selectedMesa);
                }}
                className="min-h-[44px] w-full flex items-center justify-center space-x-2 rounded-xl bg-sage-700 hover:bg-sage-800 dark:bg-sage-600 dark:hover:bg-sage-500 py-2.5 text-xs sm:text-sm font-semibold text-white"
              >
                <CreditCard className="h-4 w-4" />
                <span>Cobrar Cuenta (S/ {calculosPrecuenta.total.toFixed(2)})</span>
              </button>

              <div className="flex space-x-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[40px] flex-1 flex items-center justify-center space-x-1.5 rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 py-2 text-xs font-medium text-charcoal-800 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Imprimir</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowVerCuentaModal(false)}
                  className="min-h-[40px] flex-1 rounded-xl border border-sand-300 dark:border-slateSurface-600 py-2 text-xs font-medium text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-50 dark:hover:bg-slateSurface-700"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Cobro Minimalista (Square POS style) */}
      {showCobroModal && selectedMesa && pedidoActivoMesa && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-900/50 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-white dark:bg-slateSurface-800 p-6 shadow-2xl border border-sand-200 dark:border-slateSurface-600 animate-feedback">
            <div className="flex items-center justify-between pb-1">
              <div className="flex items-center space-x-2 text-xs font-medium text-charcoal-600 dark:text-[#A8B0AB]">
                <span className="font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                  Mesa #{selectedMesa.numero}
                </span>
                <span>·</span>
                <span>
                  {pedidosActivosMesa.length > 1
                    ? `Comandas ${pedidosActivosMesa.map((p) => `#${p.id}`).join(', ')}`
                    : `Comanda #${pedidoActivoMesa.id}`}
                </span>
                <span>·</span>
                <span>{detallesCuentaMesa.length} ítems</span>
              </div>
              <button
                type="button"
                onClick={() => setShowCobroModal(false)}
                aria-label="Cerrar"
                className="rounded-lg p-1.5 text-charcoal-500 dark:text-[#A8B0AB] hover:text-charcoal-800 dark:hover:text-[#F0F2EF] hover:bg-sand-100 dark:hover:bg-slateSurface-700 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="text-center py-4">
              <span className="text-[10px] font-bold text-charcoal-500 dark:text-[#A8B0AB] uppercase tracking-wider">
                Monto Total a Cobrar
              </span>
              <div className="mt-1 text-4xl sm:text-5xl font-bold tracking-tight text-charcoal-900 dark:text-[#F0F2EF] tabular-nums">
                <span className="text-2xl font-medium text-charcoal-400 dark:text-[#8E9791] mr-1">
                  S/
                </span>
                {totalCuentaMesa.toFixed(2)}
              </div>
              <div className="mt-1.5 text-[11px] text-charcoal-500 dark:text-[#A8B0AB] font-medium tabular-nums">
                Base S/ {calculosPrecuenta.subtotal.toFixed(2)} · IGV (18%) S/{' '}
                {calculosPrecuenta.igv.toFixed(2)}
              </div>
            </div>

            <form onSubmit={handleConfirmarCobro} className="space-y-4">
              <div className="space-y-2">
                <div className="grid grid-cols-2 p-1 rounded-xl bg-sand-100 dark:bg-slateSurface-700 text-xs font-medium">
                  <button
                    type="button"
                    onClick={() => {
                      setTipoComprobante('BOLETA');
                      setMostrarCamposCliente(false);
                    }}
                    className={`min-h-[36px] py-1.5 rounded-lg text-center transition-all ${
                      tipoComprobante === 'BOLETA'
                        ? 'bg-white dark:bg-slateSurface-800 text-charcoal-900 dark:text-[#F0F2EF] font-bold shadow-xs'
                        : 'text-charcoal-600 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF]'
                    }`}
                  >
                    Boleta de Venta
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTipoComprobante('FACTURA');
                      setMostrarCamposCliente(true);
                    }}
                    className={`min-h-[36px] py-1.5 rounded-lg text-center transition-all ${
                      tipoComprobante === 'FACTURA'
                        ? 'bg-white dark:bg-slateSurface-800 text-charcoal-900 dark:text-[#F0F2EF] font-bold shadow-xs'
                        : 'text-charcoal-600 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF]'
                    }`}
                  >
                    Factura Electrónica
                  </button>
                </div>

                {tipoComprobante === 'FACTURA' ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[11px] font-semibold text-charcoal-700 dark:text-[#D5DCD7] mb-1">
                        RUC (11 dígitos) *
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={11}
                        value={clienteDocumento}
                        onChange={(e) => setClienteDocumento(e.target.value)}
                        placeholder="20601234567"
                        className="w-full min-h-[38px] rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 px-3 py-1.5 text-xs text-charcoal-900 dark:text-[#F0F2EF] focus:border-sage-600 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-charcoal-700 dark:text-[#D5DCD7] mb-1">
                        Razón Social *
                      </label>
                      <input
                        type="text"
                        required
                        value={clienteNombre}
                        onChange={(e) => setClienteNombre(e.target.value)}
                        placeholder="Empresa SAC"
                        className="w-full min-h-[38px] rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 px-3 py-1.5 text-xs text-charcoal-900 dark:text-[#F0F2EF] focus:border-sage-600 focus:outline-none"
                      />
                    </div>
                  </div>
                ) : (
                  <div>
                    {!mostrarCamposCliente ? (
                      <button
                        type="button"
                        onClick={() => setMostrarCamposCliente(true)}
                        className="text-xs text-sage-700 dark:text-sage-300 hover:underline font-semibold transition-colors"
                      >
                        + Agregar DNI o Nombre (opcional)
                      </button>
                    ) : (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <label className="block text-[10px] font-semibold text-charcoal-600 dark:text-[#A8B0AB] mb-0.5">
                            DNI Cliente
                          </label>
                          <input
                            type="text"
                            maxLength={8}
                            value={clienteDocumento}
                            onChange={(e) => setClienteDocumento(e.target.value)}
                            placeholder="72819201"
                            className="w-full min-h-[36px] rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 px-3 py-1 text-xs text-charcoal-900 dark:text-[#F0F2EF] focus:border-sage-600 focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-semibold text-charcoal-600 dark:text-[#A8B0AB] mb-0.5">
                            Nombre
                          </label>
                          <input
                            type="text"
                            value={clienteNombre}
                            onChange={(e) => setClienteNombre(e.target.value)}
                            placeholder="Clientes Varios"
                            className="w-full min-h-[36px] rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 px-3 py-1 text-xs text-charcoal-900 dark:text-[#F0F2EF] focus:border-sage-600 focus:outline-none"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                <div className="grid grid-cols-4 p-1 rounded-xl bg-sand-100 dark:bg-slateSurface-700 text-xs font-medium">
                  {(['EFECTIVO', 'TARJETA', 'YAPE', 'PLIN'] as MetodoPago[]).map((metodo) => (
                    <button
                      key={metodo}
                      type="button"
                      onClick={() => setMetodoPago(metodo)}
                      className={`min-h-[36px] py-1.5 flex items-center justify-center space-x-1 rounded-lg transition-all ${
                        metodoPago === metodo
                          ? 'bg-white dark:bg-slateSurface-800 text-charcoal-900 dark:text-[#F0F2EF] font-bold shadow-xs'
                          : 'text-charcoal-600 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF]'
                      }`}
                    >
                      {metodo === 'EFECTIVO' && <Banknote className="h-3.5 w-3.5" />}
                      {metodo === 'TARJETA' && <CreditCard className="h-3.5 w-3.5" />}
                      {(metodo === 'YAPE' || metodo === 'PLIN') && <QrCode className="h-3.5 w-3.5" />}
                      <span className="text-[11px]">{metodo === 'TARJETA' ? 'POS' : metodo}</span>
                    </button>
                  ))}
                </div>

                {metodoPago === 'EFECTIVO' ? (
                  <div className="space-y-3 pt-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-charcoal-500 dark:text-[#A8B0AB] font-medium mr-1">
                        Rápido:
                      </span>
                      {quickCashOptions.map((opt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setMontoRecibido(String(opt.toFixed(2)))}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-all tabular-nums ${
                            parseFloat(montoRecibido) === opt
                              ? 'border-sage-600 bg-sage-50 dark:bg-sage-900/40 text-sage-800 dark:text-sage-300 ring-1 ring-sage-600'
                              : 'border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 text-charcoal-800 dark:text-[#E2E6E3] hover:bg-sand-50 dark:hover:bg-slateSurface-600'
                          }`}
                        >
                          {opt === totalCuentaMesa
                            ? `Exacto S/ ${opt.toFixed(2)}`
                            : `S/ ${opt.toFixed(2)}`}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-sand-50 dark:bg-slateSurface-700 border border-sand-200 dark:border-slateSurface-600">
                      <div className="flex-1">
                        <label className="block text-[10px] font-bold text-charcoal-600 dark:text-[#A8B0AB] uppercase">
                          Dinero Recibido
                        </label>
                        <div className="relative mt-1 flex items-center">
                          <span className="absolute left-2.5 text-xs text-charcoal-500 dark:text-[#A8B0AB] font-bold">
                            S/
                          </span>
                          <input
                            type="number"
                            step="0.10"
                            value={montoRecibido}
                            onChange={(e) => setMontoRecibido(e.target.value)}
                            placeholder="0.00"
                            required
                            className="w-full min-h-[38px] rounded-lg border border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 pl-7 pr-3 py-1.5 text-sm font-bold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums focus:border-sage-600 focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="block text-[10px] font-bold text-charcoal-600 dark:text-[#A8B0AB] uppercase">
                          Vuelto
                        </span>
                        <div
                          className={`mt-1 text-lg font-extrabold tracking-tight tabular-nums ${
                            vueltoCalculado > 0
                              ? 'text-sage-700 dark:text-sage-300'
                              : 'text-charcoal-500 dark:text-[#A8B0AB]'
                          }`}
                        >
                          S/ {vueltoCalculado.toFixed(2)}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="pt-1">
                    <label className="block text-[11px] font-semibold text-charcoal-700 dark:text-[#D5DCD7] mb-1">
                      {metodoPago === 'TARJETA'
                        ? 'Nº de Operación / Voucher POS (Opcional)'
                        : 'Código de Operación Yape / Plin (Opcional)'}
                    </label>
                    <input
                      type="text"
                      value={referenciaPago}
                      onChange={(e) => setReferenciaPago(e.target.value)}
                      placeholder={metodoPago === 'TARJETA' ? 'Ej. OP-48192' : 'Ej. 091823'}
                      className="w-full min-h-[40px] rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 px-3 py-2 text-xs text-charcoal-900 dark:text-[#F0F2EF] focus:border-sage-600 focus:outline-none"
                    />
                  </div>
                )}
              </div>

              <div className="pt-2 space-y-1.5">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[48px] flex items-center justify-center space-x-2 rounded-xl bg-sage-700 hover:bg-sage-800 dark:bg-sage-600 dark:hover:bg-sage-500 text-white font-bold text-xs sm:text-sm shadow-sm transition-all disabled:opacity-50 btn-action"
                >
                  {isSubmitting ? (
                    <span>Procesando cobro...</span>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>
                        Cobrar S/ {totalCuentaMesa.toFixed(2)} y Liberar Mesa
                      </span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowCobroModal(false)}
                  className="w-full py-1.5 text-center text-xs font-medium text-charcoal-500 dark:text-[#A8B0AB] hover:text-charcoal-900 dark:hover:text-[#F0F2EF] transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Comprobante Pagado */}
      {ticketParaVer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-900/50 p-4 backdrop-blur-xs">
          <div className="printable-ticket w-full max-w-sm rounded-2xl bg-white dark:bg-slateSurface-800 p-6 shadow-2xl border border-sand-200 dark:border-slateSurface-600 font-mono text-xs">
            <div className="text-center border-b border-dashed border-sand-300 dark:border-slateSurface-600 pb-3">
              <h2 className="font-bold text-sm tracking-tight text-charcoal-900 dark:text-[#F0F2EF]">
                LA BODEGA VERDE
              </h2>
              <p className="text-[10px] text-charcoal-600 dark:text-[#A8B0AB]">RUC: 20518934121</p>
              <p className="text-[10px] text-charcoal-600 dark:text-[#A8B0AB]">
                Jr. Sucre 335A, Barranco - Lima
              </p>
              <div className="mt-2 inline-block rounded border border-sage-300 dark:border-sage-600 bg-sage-50 dark:bg-sage-900/40 px-2.5 py-0.5 text-[10px] font-bold text-sage-800 dark:text-sage-300">
                {ticketParaVer.tipo} ELECTRÓNICA · PAGADO
              </div>
              <p className="mt-1 font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                {ticketParaVer.serie}-{String(ticketParaVer.numeroCorrelativo).padStart(6, '0')}
              </p>
            </div>

            <div className="py-2.5 border-b border-dashed border-sand-300 dark:border-slateSurface-600 space-y-1 text-[11px] text-charcoal-800 dark:text-[#E2E6E3]">
              <p>Fecha: {new Date(ticketParaVer.fechaEmision).toLocaleString()}</p>
              <p>Cliente: {ticketParaVer.clienteNombre || 'Clientes Varios'}</p>
              {ticketParaVer.clienteDocumento && <p>Doc: {ticketParaVer.clienteDocumento}</p>}
              <p>Mesa: #{ticketParaVer.pedido?.mesa?.numero || selectedMesa?.numero || '-'}</p>
            </div>

            <div className="py-2.5 border-b border-dashed border-sand-300 dark:border-slateSurface-600 space-y-1.5 text-[11px] text-charcoal-800 dark:text-[#E2E6E3]">
              {ticketParaVer.pedido?.detalles?.map((det, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>
                    {det.cantidad}x {det.plato?.nombre || 'Ítem'}
                  </span>
                  <span className="tabular-nums">
                    S/ {(det.cantidad * Number(det.precioUnitario)).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="py-2.5 border-b border-dashed border-sand-300 dark:border-slateSurface-600 space-y-1 text-[11px] text-charcoal-800 dark:text-[#E2E6E3]">
              <div className="flex justify-between">
                <span>OP. GRAVADA:</span>
                <span className="tabular-nums">S/ {Number(ticketParaVer.subtotal).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>I.G.V. (18%):</span>
                <span className="tabular-nums">S/ {Number(ticketParaVer.igv).toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold text-xs pt-1 text-charcoal-900 dark:text-[#F0F2EF]">
                <span>IMPORTE TOTAL:</span>
                <span className="tabular-nums">S/ {Number(ticketParaVer.total).toFixed(2)}</span>
              </div>
            </div>

            <div className="py-2.5 text-[10px] text-charcoal-700 dark:text-[#B4BCB7] space-y-0.5">
              {ticketParaVer.pagos?.map((p, idx) => (
                <div key={idx} className="flex justify-between">
                  <span>FORMA DE PAGO: {p.metodoPago}</span>
                  <span className="tabular-nums">S/ {Number(p.monto).toFixed(2)}</span>
                </div>
              ))}
              {ticketParaVer.pagos?.[0]?.vuelto && (
                <div className="flex justify-between text-sage-800 dark:text-sage-300 font-bold">
                  <span>VUELTO:</span>
                  <span className="tabular-nums">
                    S/ {Number(ticketParaVer.pagos[0].vuelto).toFixed(2)}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-4 border-t border-dashed border-sand-300 dark:border-slateSurface-600 pt-3 text-center text-[10px] text-charcoal-600 dark:text-[#A8B0AB]">
              <p>¡Gracias por su visita a La Bodega Verde!</p>
              <p>Representación impresa de comprobante electrónico</p>
            </div>

            <div className="no-print print:hidden mt-4 flex space-x-2 font-sans">
              <button
                onClick={() => window.print()}
                className="min-h-[40px] flex-1 flex items-center justify-center space-x-1.5 rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 py-2 text-xs font-medium text-charcoal-800 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Imprimir</span>
              </button>
              <button
                onClick={() => setTicketParaVer(null)}
                className="min-h-[40px] flex-1 rounded-xl bg-sage-600 hover:bg-sage-700 py-2 text-xs font-semibold text-white"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
