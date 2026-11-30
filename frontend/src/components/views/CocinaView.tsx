'use client';

import React, { useState, useEffect } from 'react';
import { Pedido, EstadoPedido, Plato } from '@/types';
import { Clock, CheckCircle2, Play, SlidersHorizontal, X } from 'lucide-react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface CocinaViewProps {
  initialPedidos: Pedido[];
  platos?: Plato[];
  onPlatoUpdated?: (plato: Plato) => void;
  showToast: (msg: string, type?: 'success' | 'alert' | 'error') => void;
}

type FiltroEstadoCocina = 'TODAS' | 'PENDIENTE' | 'EN_PREPARACION' | 'LISTO';

function formatElapsedTime(fechaCreacion: string, nowMs: number): { label: string; isUrgent: boolean } {
  const diffMin = Math.max(0, Math.floor((nowMs - new Date(fechaCreacion).getTime()) / 60000));
  if (diffMin < 1) return { label: 'Recién llegada', isUrgent: false };
  if (diffMin === 1) return { label: 'Hace 1 min', isUrgent: false };
  return { label: `Hace ${diffMin} min`, isUrgent: diffMin >= 12 };
}

export const CocinaView: React.FC<CocinaViewProps> = ({
  initialPedidos,
  platos = [],
  onPlatoUpdated,
  showToast,
}) => {
  const [pedidos, setPedidos] = useState<Pedido[]>(initialPedidos);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [filtroEstado, setFiltroEstado] = useState<FiltroEstadoCocina>('TODAS');
  const [showCartaModal, setShowCartaModal] = useState(false);
  const [togglingPlatoId, setTogglingPlatoId] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // refresco de reloj cada 30s para medir tiempo de espera en cocina
  useEffect(() => {
    const timer = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  // sincronizacion websocket en tiempo real
  useEffect(() => {
    setPedidos(initialPedidos);
    const socket = getSocket();

    socket.on('nuevo_pedido_cocina', (nuevoPedido: Pedido) => {
      setPedidos((prev) => {
        if (prev.some((p) => p.id === nuevoPedido.id)) return prev;
        return [nuevoPedido, ...prev];
      });
      showToast(`Nueva comanda recibida para Mesa #${nuevoPedido.mesa?.numero}`, 'alert');
    });

    socket.on('pedido_actualizado', (actualizado: any) => {
      setPedidos((prev) =>
        prev.map((p) => (p.id === actualizado.id ? { ...p, estado: actualizado.estado } : p))
      );
    });

    return () => {
      socket.off('nuevo_pedido_cocina');
      socket.off('pedido_actualizado');
    };
  }, [initialPedidos, showToast]);

  // Orden FIFO (las mas antiguas arriba/primero para atender en orden de llegada)
  const activePedidos = pedidos
    .filter(
      (p) => p.estado === 'PENDIENTE' || p.estado === 'EN_PREPARACION' || p.estado === 'LISTO'
    )
    .sort((a, b) => new Date(a.fechaCreacion).getTime() - new Date(b.fechaCreacion).getTime());

  const pendientesCount = activePedidos.filter((p) => p.estado === 'PENDIENTE').length;
  const enPrepCount = activePedidos.filter((p) => p.estado === 'EN_PREPARACION').length;
  const listosCount = activePedidos.filter((p) => p.estado === 'LISTO').length;

  const displayedPedidos =
    filtroEstado === 'TODAS'
      ? activePedidos
      : activePedidos.filter((p) => p.estado === filtroEstado);

  const handleUpdateStatus = async (pedidoId: number, nuevoEstado: EstadoPedido) => {
    setLoadingId(pedidoId);
    try {
      await api.actualizarEstadoPedido(pedidoId, nuevoEstado);

      setPedidos((prev) =>
        prev.map((p) => (p.id === pedidoId ? { ...p, estado: nuevoEstado } : p))
      );

      if (nuevoEstado === 'LISTO') {
        showToast(`Comanda #${pedidoId} marcada como lista. Mesero notificado.`, 'success');
      }
    } catch (err: any) {
      showToast(err.message || 'Error al actualizar comanda', 'error');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-5 sm:px-6 sm:py-6">
      {/* Cabecera optimizada para pantallas cuadradas, tablets y monitores */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between pb-4 border-b border-sand-200 dark:border-slateSurface-600 mb-5 gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-charcoal-900 dark:text-[#F0F2EF] tracking-tight">
            Pantalla de Cocina
          </h2>
          <p className="text-xs sm:text-sm font-medium text-charcoal-500 dark:text-[#A8B0AB] mt-0.5">
            Comandas ordenadas por llegada (FIFO)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Filtros táctiles grandes para pantalla cuadrada / tablet */}
          <div className="flex flex-wrap items-center gap-1 rounded-2xl bg-sand-100 dark:bg-slateSurface-700 p-1 border border-sand-200/80 dark:border-slateSurface-600">
            {(
              [
                { id: 'TODAS', label: `Todas (${activePedidos.length})` },
                { id: 'PENDIENTE', label: `Pendientes (${pendientesCount})` },
                { id: 'EN_PREPARACION', label: `Preparando (${enPrepCount})` },
                { id: 'LISTO', label: `Listas (${listosCount})` },
              ] as { id: FiltroEstadoCocina; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFiltroEstado(tab.id)}
                className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs sm:text-sm font-semibold transition-all ${
                  filtroEstado === tab.id
                    ? 'bg-white dark:bg-slateSurface-800 text-sage-800 dark:text-sage-300 shadow-2xs ring-1 ring-sand-200 dark:ring-slateSurface-600'
                    : 'text-charcoal-600 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowCartaModal(true)}
            className="min-h-[44px] flex items-center space-x-2 rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 px-4 py-2 text-xs sm:text-sm font-semibold text-charcoal-800 dark:text-[#F0F2EF] hover:bg-sand-50 dark:hover:bg-slateSurface-700 btn-action shadow-2xs transition-all"
          >
            <SlidersHorizontal className="h-4 w-4 text-sage-600 dark:text-sage-400" />
            <span>Disponibilidad de Carta</span>
          </button>
        </div>
      </div>

      {/* Grid adaptable a pantallas cuadradas (1:1 / 4:3) y widescreen */}
      {displayedPedidos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-sand-300 dark:border-slateSurface-600 p-12 sm:p-16 text-center bg-white/70 dark:bg-slateSurface-800/50">
          <Clock className="mx-auto h-10 w-10 text-charcoal-400 dark:text-[#8E9791] mb-3" />
          <h3 className="text-base font-bold text-charcoal-800 dark:text-[#F0F2EF]">
            {activePedidos.length === 0
              ? 'No hay comandas pendientes'
              : 'No hay comandas en este estado'}
          </h3>
          <p className="text-xs sm:text-sm text-charcoal-500 dark:text-[#A8B0AB] mt-1">
            Las nuevas órdenes tomadas en salón aparecerán aquí al instante
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {displayedPedidos.map((pedido) => {
            const isPendiente = pedido.estado === 'PENDIENTE';
            const isEnPrep = pedido.estado === 'EN_PREPARACION';
            const isListo = pedido.estado === 'LISTO';
            const elapsed = formatElapsedTime(pedido.fechaCreacion, nowMs);

            return (
              <div
                key={pedido.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white dark:bg-slateSurface-800 p-5 sm:p-6 shadow-xs transition-all ${
                  isListo
                    ? 'border-sage-400 dark:border-sage-600 ring-2 ring-sage-400/40 dark:ring-sage-500/30'
                    : isEnPrep
                    ? 'border-amberPastel-300 dark:border-amberPastel-600/60 ring-1 ring-amberPastel-200 dark:ring-amberPastel-700/30'
                    : 'border-sand-200 dark:border-slateSurface-600'
                }`}
              >
                <div>
                  {/* Cabecera legible a distancia */}
                  <div className="flex items-start justify-between gap-2 pb-4 border-b border-sand-100 dark:border-slateSurface-600">
                    <div>
                      <div className="flex items-center space-x-2">
                        <span className="text-base sm:text-lg font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                          Comanda #{pedido.id}
                        </span>
                        <span
                          className={`inline-flex items-center space-x-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            elapsed.isUrgent
                              ? 'bg-terracotta-100 dark:bg-terracotta-900/50 text-terracotta-700 dark:text-terracotta-300'
                              : 'bg-sand-100 dark:bg-slateSurface-700 text-charcoal-600 dark:text-[#B4BCB7]'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          <span>{elapsed.label}</span>
                        </span>
                      </div>
                      <span className="block text-sm sm:text-base font-bold text-sage-700 dark:text-sage-300 mt-1">
                        Mesa #{pedido.mesa?.numero}
                      </span>
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-bold whitespace-nowrap ${
                        isListo
                          ? 'bg-sage-100 dark:bg-sage-900/60 text-sage-800 dark:text-sage-300'
                          : isEnPrep
                          ? 'bg-amberPastel-100 dark:bg-amberPastel-900/50 text-amberPastel-800 dark:text-amberPastel-300'
                          : 'bg-sand-100 dark:bg-slateSurface-700 text-charcoal-700 dark:text-[#D5DCD7]'
                      }`}
                    >
                      {isListo
                        ? 'Listo para servir'
                        : isEnPrep
                        ? 'En preparación'
                        : 'Pendiente'}
                    </span>
                  </div>

                  {/* Ítems con alto contraste para lectura rápida en cocina */}
                  <div className="mt-4 space-y-3.5">
                    {pedido.detalles.map((det, idx) => (
                      <div key={idx}>
                        <div className="flex items-start space-x-2.5">
                          <span className="inline-flex min-w-[32px] h-7 items-center justify-center rounded-lg bg-sand-100 dark:bg-slateSurface-700 px-1.5 text-sm sm:text-base font-extrabold text-charcoal-900 dark:text-[#F0F2EF] tabular-nums">
                            {det.cantidad}x
                          </span>
                          <span className="text-sm sm:text-base font-semibold text-charcoal-900 dark:text-[#F0F2EF] leading-snug pt-0.5">
                            {det.plato?.nombre || 'Ítem'}
                          </span>
                        </div>
                        {det.notasPersonalizadas && (
                          <div className="ml-10 mt-1.5 rounded-lg bg-amberPastel-50 dark:bg-amberPastel-900/30 px-3 py-1.5 text-xs sm:text-sm font-semibold text-amberPastel-900 dark:text-amberPastel-200 border border-amberPastel-200 dark:border-amberPastel-700/50 inline-block">
                            Nota: {det.notasPersonalizadas}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Botones táctiles grandes (>= 48px) */}
                <div className="mt-6 pt-4 border-t border-sand-100 dark:border-slateSurface-600">
                  {isPendiente && (
                    <button
                      onClick={() => handleUpdateStatus(pedido.id, 'EN_PREPARACION')}
                      disabled={loadingId === pedido.id}
                      className="flex min-h-[48px] w-full items-center justify-center space-x-2 rounded-xl border border-sand-300 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 py-3 text-sm sm:text-base font-bold text-charcoal-900 dark:text-[#F0F2EF] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action transition-all"
                    >
                      <Play className="h-4 w-4" />
                      <span>Iniciar Preparación</span>
                    </button>
                  )}

                  {isEnPrep && (
                    <button
                      onClick={() => handleUpdateStatus(pedido.id, 'LISTO')}
                      disabled={loadingId === pedido.id}
                      className="flex min-h-[48px] w-full items-center justify-center space-x-2 rounded-xl bg-sage-600 hover:bg-sage-700 dark:bg-sage-600 dark:hover:bg-sage-500 py-3 text-sm sm:text-base font-bold text-white btn-action shadow-xs transition-all"
                    >
                      <CheckCircle2 className="h-5 w-5" />
                      <span>Marcar Listo para Servir</span>
                    </button>
                  )}

                  {isListo && (
                    <div className="flex min-h-[48px] w-full items-center justify-center space-x-2 rounded-xl border border-sage-200 dark:border-sage-700/50 bg-sage-50 dark:bg-sage-900/40 py-3 text-xs sm:text-sm font-bold text-sage-800 dark:text-sage-300">
                      <Clock className="h-4 w-4 text-sage-600 dark:text-sage-400" />
                      <span>Esperando confirmación del mesero</span>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Disponibilidad de Carta desde Cocina (RF-03) */}
      {showCartaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-900/50 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slateSurface-800 p-6 shadow-2xl border border-sand-200 dark:border-slateSurface-600">
            <div className="flex items-center justify-between pb-3.5 border-b border-sand-200 dark:border-slateSurface-600">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-charcoal-900 dark:text-[#F0F2EF]">
                  Disponibilidad de la Carta
                </h3>
                <p className="text-xs text-charcoal-500 dark:text-[#A8B0AB]">
                  Toca cualquier ítem para alternar entre Disponible y Agotado
                </p>
              </div>
              <button
                onClick={() => setShowCartaModal(false)}
                aria-label="Cerrar"
                className="rounded-lg p-2 text-charcoal-500 dark:text-[#A8B0AB] hover:bg-sand-100 dark:hover:bg-slateSurface-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-96 overflow-y-auto divide-y divide-sand-100 dark:divide-slateSurface-600">
              {platos.map((plato) => (
                <div key={plato.id} className="flex items-center justify-between py-3 gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-charcoal-900 dark:text-[#F0F2EF] truncate">
                      {plato.nombre}
                    </p>
                    <p className="text-xs text-charcoal-500 dark:text-[#A8B0AB]">
                      {plato.categoria?.nombre || 'Carta'} · S/ {Number(plato.precio).toFixed(2)}
                    </p>
                  </div>
                  <button
                    disabled={togglingPlatoId === plato.id}
                    onClick={async () => {
                      setTogglingPlatoId(plato.id);
                      try {
                        const updated = await api.actualizarPlato(plato.id, {
                          activo: !plato.activo,
                        });
                        onPlatoUpdated?.(updated);
                        showToast(
                          `${plato.nombre} marcado como ${updated.activo ? 'Disponible' : 'Agotado'}`,
                          updated.activo ? 'success' : 'alert'
                        );
                      } catch (err: any) {
                        showToast(err.message || 'Error al actualizar carta', 'error');
                      } finally {
                        setTogglingPlatoId(null);
                      }
                    }}
                    className={`min-h-[38px] shrink-0 rounded-xl px-4 py-1.5 text-xs font-bold transition-all disabled:opacity-50 btn-action ${
                      plato.activo
                        ? 'bg-sage-100 dark:bg-sage-900/60 text-sage-800 dark:text-sage-300 hover:bg-sage-200 dark:hover:bg-sage-900/80 border border-sage-200 dark:border-sage-700/50'
                        : 'bg-terracotta-50 dark:bg-terracotta-900/40 text-terracotta-700 dark:text-terracotta-300 border border-terracotta-200 dark:border-terracotta-700/50 hover:bg-terracotta-100 dark:hover:bg-terracotta-900/60'
                    }`}
                  >
                    {plato.activo ? 'Disponible' : 'Agotado'}
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-sand-200 dark:border-slateSurface-600 flex justify-end">
              <button
                onClick={() => setShowCartaModal(false)}
                className="min-h-[42px] rounded-xl bg-sage-600 hover:bg-sage-700 px-5 py-2 text-xs sm:text-sm font-semibold text-white btn-action"
              >
                Listo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
