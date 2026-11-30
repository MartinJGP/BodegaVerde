'use client';

import React from 'react';
import { LogOut, Sun, Moon, Leaf } from 'lucide-react';
import { Rol } from '@/types';

interface HeaderProps {
  currentTab: 'mesero' | 'cocina' | 'caja';
  onSelectTab: (tab: 'mesero' | 'cocina' | 'caja') => void;
  currentUser: { id?: number; nombre: string; rol: Rol } | null;
  onLogout: () => void;
  isConnected: boolean;
  isDark: boolean;
  onToggleTheme: () => void;
  pedidosListosCount?: number;
  cuentasPendientesCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onSelectTab,
  currentUser,
  onLogout,
  isConnected,
  isDark,
  onToggleTheme,
  pedidosListosCount = 0,
  cuentasPendientesCount = 0,
}) => {
  const rol = currentUser?.rol;
  const canMesero = rol === 'ADMIN' || rol === 'MESERO';
  const canCocina = rol === 'ADMIN' || rol === 'COCINERO';
  const canCaja = rol === 'ADMIN' || rol === 'CAJERO';
  const hasMultipleTabs = [canMesero, canCocina, canCaja].filter(Boolean).length > 1;

  const navButtons = (mobileFull = false) => (
    <>
      {canMesero && (
        <button
          onClick={() => onSelectTab('mesero')}
          className={`relative flex items-center justify-center rounded-xl px-4 sm:px-5 py-2.5 text-sm font-semibold btn-action transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ${
            mobileFull ? 'flex-1' : ''
          } ${
            currentTab === 'mesero'
              ? 'bg-white dark:bg-slateSurface-800 text-sage-800 dark:text-sage-300 shadow-sm ring-1 ring-sand-200/70 dark:ring-slateSurface-600'
              : 'text-charcoal-700 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF]'
          }`}
        >
          <span>Mesero</span>
          {pedidosListosCount > 0 && (
            <span className="ml-2 inline-flex min-w-[20px] items-center justify-center rounded-full bg-amberPastel-200 dark:bg-amberPastel-900/70 px-1.5 py-0.5 text-[11px] font-bold text-amberPastel-900 dark:text-amberPastel-200 animate-pulse">
              {pedidosListosCount}
            </span>
          )}
        </button>
      )}

      {canCocina && (
        <button
          onClick={() => onSelectTab('cocina')}
          className={`flex items-center justify-center rounded-xl px-4 sm:px-5 py-2.5 text-sm font-semibold btn-action transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ${
            mobileFull ? 'flex-1' : ''
          } ${
            currentTab === 'cocina'
              ? 'bg-white dark:bg-slateSurface-800 text-sage-800 dark:text-sage-300 shadow-sm ring-1 ring-sand-200/70 dark:ring-slateSurface-600'
              : 'text-charcoal-700 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF]'
          }`}
        >
          <span>Cocina</span>
        </button>
      )}

      {canCaja && (
        <button
          onClick={() => onSelectTab('caja')}
          className={`relative flex items-center justify-center rounded-xl px-4 sm:px-5 py-2.5 text-sm font-semibold btn-action transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500 ${
            mobileFull ? 'flex-1' : ''
          } ${
            currentTab === 'caja'
              ? 'bg-white dark:bg-slateSurface-800 text-sage-800 dark:text-sage-300 shadow-sm ring-1 ring-sand-200/70 dark:ring-slateSurface-600'
              : 'text-charcoal-700 dark:text-[#B4BCB7] hover:text-charcoal-900 dark:hover:text-[#F0F2EF]'
          }`}
        >
          <span>Caja</span>
          {cuentasPendientesCount > 0 && (
            <span className="ml-2 inline-flex min-w-[20px] items-center justify-center rounded-full bg-sage-100 dark:bg-sage-900/70 px-1.5 py-0.5 text-[11px] font-bold text-sage-800 dark:text-sage-200">
              {cuentasPendientesCount}
            </span>
          )}
        </button>
      )}
    </>
  );

  return (
    <header className="sticky top-0 z-30 border-b border-sand-200 dark:border-slateSurface-600 bg-white/95 dark:bg-slateSurface-800/95 backdrop-blur-md shadow-2xs transition-colors">
      <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6">
        <div className="flex items-center justify-between gap-3">
          {/* Identidad de Marca */}
          <div className="flex items-center space-x-3 min-w-0">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sage-100 dark:bg-sage-900/60 text-sage-700 dark:text-sage-300 border border-sage-200/80 dark:border-sage-700/40">
              <Leaf className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center space-x-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-charcoal-900 dark:text-[#F0F2EF] truncate leading-tight">
                  La Bodega Verde
                </h1>
                <span
                  title={isConnected ? 'Conectado en tiempo real' : 'Reconectando...'}
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    isConnected ? 'bg-sage-500' : 'bg-amberPastel-500 animate-pulse'
                  }`}
                />
              </div>
              <p className="text-xs font-medium text-charcoal-500 dark:text-[#A8B0AB] truncate">
                Barranco, Lima
              </p>
            </div>
          </div>

          {/* Selector de Vistas Desktop / Tablet */}
          <nav
            aria-label="Navegación principal"
            className="hidden md:flex items-center rounded-2xl bg-sand-100 dark:bg-slateSurface-700 p-1.5 border border-sand-200/80 dark:border-slateSurface-600"
          >
            {navButtons(false)}
          </nav>

          {/* Controles Derecha: Tema + Usuario + Salir */}
          <div className="flex items-center space-x-2 shrink-0">
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo gris oscuro'}
              title={isDark ? 'Modo Claro' : 'Modo Gris Oscuro'}
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 text-charcoal-700 dark:text-[#D5DCD7] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-500"
            >
              {isDark ? <Sun className="h-4 w-4 text-amberPastel-400" /> : <Moon className="h-4 w-4" />}
            </button>

            <div className="hidden lg:flex items-center space-x-2 rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 px-3.5 py-2 text-xs sm:text-sm font-semibold text-charcoal-800 dark:text-[#F0F2EF]">
              <span className="max-w-[140px] truncate">{currentUser?.nombre}</span>
              <span className="rounded-md bg-sage-100 dark:bg-sage-900/60 px-2 py-0.5 text-[10px] font-bold text-sage-800 dark:text-sage-300">
                {currentUser?.rol}
              </span>
            </div>

            <button
              type="button"
              onClick={onLogout}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="flex h-10 items-center space-x-1.5 rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 px-3 text-xs sm:text-sm font-semibold text-charcoal-700 dark:text-[#E2E6E3] hover:bg-terracotta-50 dark:hover:bg-terracotta-900/30 hover:text-terracotta-700 dark:hover:text-terracotta-300 hover:border-terracotta-200 dark:hover:border-terracotta-700/50 btn-action transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-terracotta-500"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Salir</span>
            </button>
          </div>
        </div>

        {/* Navegación Móvil Full-Width para Celulares */}
        {hasMultipleTabs && (
          <nav
            aria-label="Navegación móvil"
            className="mt-3 flex md:hidden items-center gap-1 rounded-2xl bg-sand-100 dark:bg-slateSurface-700 p-1.5 border border-sand-200/80 dark:border-slateSurface-600"
          >
            {navButtons(true)}
          </nav>
        )}
      </div>
    </header>
  );
};
