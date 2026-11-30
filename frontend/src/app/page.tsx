'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Header } from '@/components/Header';
import { LoginModal } from '@/components/LoginModal';
import { NotificationToast } from '@/components/NotificationToast';
import { MeseroView } from '@/components/views/MeseroView';
import { CocinaView } from '@/components/views/CocinaView';
import { CheckoutView } from '@/components/views/CheckoutView';
import { api } from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { soundManager } from '@/lib/audio';
import {
  Mesa,
  Categoria,
  Plato,
  Pedido,
  Rol,
  EstadoPedido,
} from '@/types';

const SESSION_KEY = 'bodega_verde_session';
const THEME_KEY = 'bodega_verde_theme';
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

interface SessionUser {
  id: number;
  nombre: string;
  rol: Rol;
}

function getDefaultTabForRol(rol: Rol): 'mesero' | 'cocina' | 'caja' {
  if (rol === 'COCINERO') return 'cocina';
  if (rol === 'CAJERO') return 'caja';
  return 'mesero';
}

export default function Home() {
  const [currentTab, setCurrentTab] = useState<'mesero' | 'cocina' | 'caja'>('mesero');
  const [currentUser, setCurrentUser] = useState<SessionUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [isDark, setIsDark] = useState(false);
  const [isConnected, setIsConnected] = useState(false);

  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [categorias, setCategorias] = useState<Categoria[]>([]);
  const [platos, setPlatos] = useState<Plato[]>([]);
  const [pedidos, setPedidos] = useState<Pedido[]>([]);

  const [loading, setLoading] = useState(true);

  const [toast, setToast] = useState<{
    message: string;
    type?: 'success' | 'alert' | 'error';
  } | null>(null);

  const showToast = useCallback(
    (message: string, type: 'success' | 'alert' | 'error' = 'success') => {
      setToast({ message, type });
      setTimeout(() => setToast(null), 4000);
    },
    []
  );

  // desbloqueo de audio al primer gesto del usuario
  useEffect(() => {
    const handleUnlock = () => {
      soundManager.unlockAudio();
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };

    window.addEventListener('pointerdown', handleUnlock);
    window.addEventListener('keydown', handleUnlock);

    return () => {
      window.removeEventListener('pointerdown', handleUnlock);
      window.removeEventListener('keydown', handleUnlock);
    };
  }, []);

  const loadInitialData = useCallback(async () => {
    try {
      const [
        resMesas,
        resCategorias,
        resPlatos,
        resPedidos,
      ] = await Promise.allSettled([
        api.getMesas(),
        api.getCategorias(),
        api.getPlatos(false),
        api.getPedidos(),
      ]);

      if (resMesas.status === 'fulfilled') setMesas(resMesas.value);
      if (resCategorias.status === 'fulfilled') setCategorias(resCategorias.value);
      if (resPlatos.status === 'fulfilled') setPlatos(resPlatos.value);
      if (resPedidos.status === 'fulfilled') setPedidos(resPedidos.value);
    } catch (err: any) {
      console.error('Error cargando datos:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitialData();

    // Configuración de WebSockets para sincronización en tiempo real
    const socket = getSocket();

    socket.on('connect', () => {
      setIsConnected(true);
    });

    socket.on('disconnect', () => {
      setIsConnected(false);
    });

    socket.on('nuevo_pedido_cocina', (nuevoPedido: Pedido) => {
      setPedidos((prev) => {
        if (prev.some((p) => p.id === nuevoPedido.id)) return prev;
        return [nuevoPedido, ...prev];
      });
      setMesas((prev) =>
        prev.map((m) => (m.id === nuevoPedido.mesaId ? { ...m, estado: 'OCUPADA' } : m))
      );
    });

    socket.on('pedido_actualizado', (actualizado: any) => {
      setPedidos((prev) =>
        prev.map((p) => (p.id === actualizado.id ? { ...p, ...actualizado } : p))
      );
    });

    // notificacion sonora y toast cuando cocina despacha pedido
    socket.on(
      'notificar_mesero',
      (data: { pedidoId: number; mesaNumero?: number; mensaje: string }) => {
        soundManager.playOrderReady();
        showToast(
          data.mensaje || `Pedido #${data.pedidoId} listo para servir en mesa`,
          'success'
        );
        setPedidos((prev) =>
          prev.map((p) => (p.id === data.pedidoId ? { ...p, estado: 'LISTO' } : p))
        );
        api.getPedidos().then(setPedidos).catch(() => {});
        api.getMesas().then(setMesas).catch(() => {});
      }
    );

    socket.on('mesa_actualizada', (mesaActualizada: Mesa) => {
      setMesas((prev) =>
        prev.map((m) => (m.id === mesaActualizada.id ? mesaActualizada : m))
      );
    });

    socket.on('carta_actualizada', (platoActualizado: Plato) => {
      setPlatos((prev) =>
        prev.map((p) => (p.id === platoActualizado.id ? { ...p, ...platoActualizado } : p))
      );
    });

    return () => {
      socket.off('connect');
      socket.off('disconnect');
      socket.off('nuevo_pedido_cocina');
      socket.off('pedido_actualizado');
      socket.off('notificar_mesero');
      socket.off('mesa_actualizada');
      socket.off('carta_actualizada');
    };
  }, [loadInitialData, showToast]);

  const handleOrderCreated = async () => {
    loadInitialData();
  };

  const handleUpdatePedidoEstado = async (pedidoId: number, nuevoEstado: EstadoPedido) => {
    await api.actualizarEstadoPedido(pedidoId, nuevoEstado);
    setPedidos((prev) =>
      prev.map((p) => (p.id === pedidoId ? { ...p, estado: nuevoEstado } : p))
    );
    api.getMesas().then(setMesas).catch(() => {});
  };

  // Generar cuenta para mesa y marcar en pago hacia caja
  const handleGenerarCuenta = async (mesaId: number) => {
    try {
      await api.actualizarMesa(mesaId, { estado: 'EN_PAGO' });
      setMesas((prev) =>
        prev.map((m) => (m.id === mesaId ? { ...m, estado: 'EN_PAGO' } : m))
      );
      const mesaNum = mesas.find((m) => m.id === mesaId)?.numero || mesaId;
      showToast(`Cuenta de Mesa #${mesaNum} enviada a Caja`, 'success');
      soundManager.playActionComplete();
    } catch (err: any) {
      showToast(err.message || 'Error al generar cuenta de la mesa', 'error');
    }
  };

  // Desocupar mesa y dejarla disponible para nuevos comensales
  const handleDesocuparMesa = async (mesaId: number) => {
    try {
      await api.actualizarMesa(mesaId, { estado: 'DISPONIBLE' });
      setMesas((prev) =>
        prev.map((m) => (m.id === mesaId ? { ...m, estado: 'DISPONIBLE' } : m))
      );
      setPedidos((prev) =>
        prev.map((p) =>
          p.mesaId === mesaId && p.estado !== 'PAGADO' && p.estado !== 'CANCELADO'
            ? { ...p, estado: 'CANCELADO' }
            : p
        )
      );
      const mesaNum = mesas.find((m) => m.id === mesaId)?.numero || mesaId;
      showToast(`Mesa #${mesaNum} desocupada y disponible para nuevos clientes`, 'success');
      soundManager.playActionComplete();
    } catch (err: any) {
      showToast(err.message || 'Error al desocupar la mesa', 'error');
    }
  };

  // restaurar sesion de 1 dia y preferencia de tema (claro / gris oscuro)
  useEffect(() => {
    try {
      const savedTheme = window.localStorage.getItem(THEME_KEY);
      if (savedTheme === 'dark') {
        setIsDark(true);
        document.documentElement.classList.add('dark');
      } else {
        document.documentElement.classList.remove('dark');
      }

      const raw = window.localStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed?.expiresAt && Date.now() < parsed.expiresAt && parsed?.usuario) {
          setCurrentUser(parsed.usuario);
          setCurrentTab(getDefaultTabForRol(parsed.usuario.rol));
        } else {
          window.localStorage.removeItem(SESSION_KEY);
        }
      }
    } catch {
      window.localStorage.removeItem(SESSION_KEY);
    } finally {
      setAuthChecked(true);
    }
  }, []);

  const toggleTheme = () => {
    setIsDark((prev) => {
      const next = !prev;
      if (next) {
        document.documentElement.classList.add('dark');
        window.localStorage.setItem(THEME_KEY, 'dark');
      } else {
        document.documentElement.classList.remove('dark');
        window.localStorage.setItem(THEME_KEY, 'light');
      }
      return next;
    });
  };

  const handleLoginSuccess = (payload: {
    access_token: string;
    usuario: SessionUser;
  }) => {
    const sessionData = {
      access_token: payload.access_token,
      usuario: payload.usuario,
      expiresAt: Date.now() + ONE_DAY_MS,
    };
    window.localStorage.setItem(SESSION_KEY, JSON.stringify(sessionData));
    setCurrentUser(payload.usuario);
    setCurrentTab(getDefaultTabForRol(payload.usuario.rol));
    showToast(`Bienvenido, ${payload.usuario.nombre}`, 'success');
  };

  const handleLogout = () => {
    window.localStorage.removeItem(SESSION_KEY);
    setCurrentUser(null);
    showToast('Sesión cerrada', 'alert');
  };

  // Cantidad de pedidos listos esperando ser servidos
  const pedidosListosCount = pedidos.filter((p) => p.estado === 'LISTO').length;

  // Cantidad de cuentas enviadas a caja (estado EN_PAGO)
  const cuentasPendientesCount = mesas.filter((m) => m.estado === 'EN_PAGO').length;

  if (!authChecked) {
    return (
      <div className="min-h-screen bg-sand-50 dark:bg-slateSurface-900 flex items-center justify-center">
        <span className="text-xs font-medium text-charcoal-500 dark:text-[#A8B0AB]">
          Verificando sesión...
        </span>
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        <LoginModal
          isDark={isDark}
          onToggleTheme={toggleTheme}
          onLoginSuccess={handleLoginSuccess}
        />
        {toast && (
          <NotificationToast
            message={toast.message}
            type={toast.type}
            onClose={() => setToast(null)}
          />
        )}
      </>
    );
  }

  const canMesero = currentUser.rol === 'ADMIN' || currentUser.rol === 'MESERO';
  const canCocina = currentUser.rol === 'ADMIN' || currentUser.rol === 'COCINERO';
  const canCaja = currentUser.rol === 'ADMIN' || currentUser.rol === 'CAJERO';

  return (
    <div className="min-h-screen bg-sand-50 dark:bg-slateSurface-900 flex flex-col transition-colors">
      {/* Barra Superior con selector según rol */}
      <Header
        currentTab={currentTab}
        onSelectTab={setCurrentTab}
        currentUser={currentUser}
        onLogout={handleLogout}
        isConnected={isConnected}
        isDark={isDark}
        onToggleTheme={toggleTheme}
        pedidosListosCount={pedidosListosCount}
        cuentasPendientesCount={cuentasPendientesCount}
      />

      {/* Contenido Principal */}
      <main className="flex-1">
        {loading ? (
          <div className="flex h-64 items-center justify-center">
            <div className="flex items-center space-x-2 text-xs text-charcoal-700/60 dark:text-[#A8B0AB]">
              <span className="h-2 w-2 rounded-full bg-sage-500 animate-pulse" />
              <span>Cargando datos del sistema...</span>
            </div>
          </div>
        ) : (
          <>
            {currentTab === 'mesero' && canMesero && (
              <MeseroView
                mesas={mesas}
                categorias={categorias}
                platos={platos}
                pedidos={pedidos}
                currentUserId={currentUser.id}
                onOrderCreated={handleOrderCreated}
                onUpdatePedidoEstado={handleUpdatePedidoEstado}
                onGenerarCuenta={handleGenerarCuenta}
                onDesocuparMesa={handleDesocuparMesa}
                showToast={showToast}
              />
            )}

            {currentTab === 'cocina' && canCocina && (
              <CocinaView
                initialPedidos={pedidos}
                platos={platos}
                onPlatoUpdated={(actualizado) => {
                  setPlatos((prev) =>
                    prev.map((p) => (p.id === actualizado.id ? { ...p, ...actualizado } : p))
                  );
                }}
                showToast={showToast}
              />
            )}

            {currentTab === 'caja' && canCaja && (
              <CheckoutView
                mesas={mesas}
                pedidos={pedidos}
                currentUserId={currentUser.id}
                onCobroCompletado={loadInitialData}
                showToast={showToast}
              />
            )}
          </>
        )}
      </main>

      {/* Notificación Toast Sutil para Acciones */}
      {toast && (
        <NotificationToast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </div>
  );
}
