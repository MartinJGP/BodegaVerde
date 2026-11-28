'use client';

import React, { useState, useEffect } from 'react';
import { Pedido, EstadoPedido, Plato } from '@/types';
import { Clock, CheckCircle2, Play, Check, SlidersHorizontal, X } from 'lucide-react';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';

interface CocinaViewProps {
  initialPedidos: Pedido[];
  platos?: Plato[];
  onPlatoUpdated?: (plato: Plato) => void;
  showToast: (msg: string, type?: 'success' | 'alert' | 'error') => void;
}

export const CocinaView: React.FC<CocinaViewProps> = ({
  initialPedidos,
  platos = [],
  onPlatoUpdated,
  showToast,
}) => {
  const [pedidos, setPedidos] = useState<Pedido[]>(initialPedidos);
  const [loadingId, setLoadingId] = useState<number | null>(null);
  const [showCartaModal, setShowCartaModal] = useState(false);
  const [togglingPlatoId, setTogglingPlatoId] = useState<number | null>(null);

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

  const activePedidos = pedidos.filter(
    (p) => p.estado === 'PENDIENTE' || p.estado === 'EN_PREPARACION' || p.estado === 'LISTO'
  );

  const handleUpdateStatus = async (pedidoId: number, nuevoEstado: EstadoPedido) => {
    setLoadingId(pedidoId);
    try {
      await api.actualizarEstadoPedido(pedidoId, nuevoEstado);

      setPedidos((prev) =>
        prev.map((p) => (p.id === pedidoId ? { ...p, estado: nuevoEstado } : p))
      );

      if (nuevoEstado === 'LISTO') {
        showToast(`Pedido #${pedidoId} marcado como listo. Mesero notificado.`, 'success');
      } else if (nuevoEstado === 'ENTREGADO') {
        showToast(`Pedido #${pedidoId} despachado a mesa`, 'success');
      }
    } catch (err: any) {
      showToast(err.message || 'Error al actualizar comanda', 'error');
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-sand-200 mb-6 gap-2">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-charcoal-900 tracking-tight">
            Pantalla de Cocina
          </h2>
          <p className="text-xs sm:text-sm font-medium text-charcoal-600">
            Comandas activas ordenadas por orden de llegada
          </p>
        </div>

        <div className="flex items-center space-x-2.5 text-xs sm:text-sm">
          <button
            onClick={() => setShowCartaModal(true)}
            className="flex items-center space-x-1.5 rounded-xl border border-sand-300 bg-white px-3.5 py-1.5 font-semibold text-charcoal-800 hover:bg-sand-50 btn-action transition-all"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-sage-700" />
            <span>Disponibilidad de Carta</span>
          </button>
          <span className="rounded-xl bg-sand-100 px-3.5 py-1.5 font-semibold text-charcoal-800">
            {activePedidos.length} {activePedidos.length === 1 ? 'comanda activa' : 'comandas activas'}
          </span>
        </div>
      </div>

      {/* Grid de Comandas */}
      {activePedidos.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-sand-300 p-12 text-center bg-white/50">
          <Clock className="mx-auto h-8 w-8 text-charcoal-700/30 mb-2" />
          <h3 className="text-sm font-bold text-charcoal-800">
            No hay comandas pendientes
          </h3>
          <p className="text-xs text-charcoal-600 mt-1">
            Las nuevas órdenes tomadas por los meseros aparecerán aquí al instante
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {activePedidos.map((pedido) => {
            const isPendiente = pedido.estado === 'PENDIENTE';
            const isEnPrep = pedido.estado === 'EN_PREPARACION';
            const isListo = pedido.estado === 'LISTO';

            return (
              <div
                key={pedido.id}
                className={`flex flex-col justify-between rounded-2xl border bg-white p-5 shadow-xs transition-all ${
                  isListo
                    ? 'border-sage-400 ring-2 ring-sage-400/50 shadow-sm'
                    : isEnPrep
                    ? 'border-amberPastel-300 ring-1 ring-amberPastel-200'
                    : 'border-sand-200'
                }`}
              >
                <div>
                  {/* Cabecera de la comanda */}
                  <div className="flex items-center justify-between pb-3.5 border-b border-sand-100">
                    <div>
                      <span className="text-sm sm:text-base font-bold text-charcoal-900">
                        Comanda #{pedido.id}
                      </span>
                      <span className="block text-xs sm:text-sm font-semibold text-sage-700 mt-0.5">
                        Mesa {pedido.mesa?.numero}
                      </span>
                    </div>

                    <span
                      className={`rounded-full px-3 py-1 text-xs font-semibold ${
                        isListo
                          ? 'bg-sage-100 text-sage-800'
                          : isEnPrep
                          ? 'bg-amberPastel-100 text-amberPastel-800'
                          : 'bg-sand-100 text-charcoal-700'
                      }`}
                    >
                      {isListo
                        ? 'Listo para servir'
                        : isEnPrep
                        ? 'En preparación'
                        : 'Pendiente'}
                    </span>
                  </div>

                  {/* Lista de platos y notas */}
                  <div className="mt-3.5 space-y-3">
                    {pedido.detalles.map((det, idx) => (
                      <div key={idx} className="text-xs sm:text-sm">
                        <div className="flex items-baseline space-x-2">
                          <span className="font-bold text-charcoal-900 w-6">
                            {det.cantidad}x
                          </span>
                          <span className="font-semibold text-charcoal-800">
                            {det.plato?.nombre || 'Plato'}
                          </span>
                        </div>
                        {det.notasPersonalizadas && (
                          <div className="ml-8 mt-1 rounded-md bg-sand-100 px-2.5 py-1 text-xs font-medium text-charcoal-700 border border-sand-200/60 inline-block">
                            Nota: {det.notasPersonalizadas}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Acciones de Cocinero */}
                <div className="mt-6 pt-3.5 border-t border-sand-100">
                  {isPendiente && (
                    <button
                      onClick={() => handleUpdateStatus(pedido.id, 'EN_PREPARACION')}
                      disabled={loadingId === pedido.id}
                      className="flex w-full items-center justify-center space-x-2 rounded-xl border border-sand-200 bg-sand-50 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold text-charcoal-800 hover:bg-sand-100 btn-action transition-all"
                    >
                      <Play className="h-3.5 w-3.5" />
                      <span>Iniciar Preparación</span>
                    </button>
                  )}

                  {isEnPrep && (
                    <button
                      onClick={() => handleUpdateStatus(pedido.id, 'LISTO')}
                      disabled={loadingId === pedido.id}
                      className="flex w-full items-center justify-center space-x-2 rounded-xl bg-sage-600 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold text-white hover:bg-sage-700 btn-action transition-all"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Marcar Listo para Servir</span>
                    </button>
                  )}

                  {isListo && (
                    <button
                      onClick={() => handleUpdateStatus(pedido.id, 'ENTREGADO')}
                      disabled={loadingId === pedido.id}
                      className="flex w-full items-center justify-center space-x-2 rounded-xl bg-sand-100 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold text-charcoal-800 hover:bg-sand-200 btn-action transition-all"
                    >
                      <Check className="h-4 w-4" />
                      <span>Confirmar Despacho a Mesa</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Disponibilidad de Carta desde Cocina (RF-03) */}
      {showCartaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-charcoal-900/40 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-sand-200">
            <div className="flex items-center justify-between pb-3 border-b border-sand-200">
              <h3 className="text-base font-bold text-charcoal-900">
                Disponibilidad de la Carta
              </h3>
              <button
                onClick={() => setShowCartaModal(false)}
                className="rounded-lg p-1 text-charcoal-500 hover:bg-sand-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 max-h-96 overflow-y-auto divide-y divide-sand-100">
              {platos.map((plato) => (
                <div key={plato.id} className="flex items-center justify-between py-2.5">
                  <div>
                    <p className="text-sm font-semibold text-charcoal-900">{plato.nombre}</p>
                    <p className="text-xs text-charcoal-500">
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
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-50 ${
                      plato.activo
                        ? 'bg-sage-100 text-sage-800 hover:bg-sage-200'
                        : 'bg-terracotta-50 text-terracotta-700 border border-terracotta-200 hover:bg-terracotta-100'
                    }`}
                  >
                    {plato.activo ? 'Disponible' : 'Agotado'}
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-4 pt-3 border-t border-sand-200 flex justify-end">
              <button
                onClick={() => setShowCartaModal(false)}
                className="rounded-xl bg-sage-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sage-700"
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
