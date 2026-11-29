'use client';

import React from 'react';
import { LogOut } from 'lucide-react';
import { Rol } from '@/types';

interface HeaderProps {
  currentTab: 'mesero' | 'cocina' | 'caja';
  onSelectTab: (tab: 'mesero' | 'cocina' | 'caja') => void;
  currentUser: { id?: number; nombre: string; rol: Rol } | null;
  onLogout: () => void;
  isConnected: boolean;
  pedidosListosCount?: number;
  cuentasPendientesCount?: number;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onSelectTab,
  currentUser,
  onLogout,
  isConnected,
  pedidosListosCount = 0,
  cuentasPendientesCount = 0,
}) => {
  const rol = currentUser?.rol;
  const canMesero = rol === 'ADMIN' || rol === 'MESERO';
  const canCocina = rol === 'ADMIN' || rol === 'COCINERO';
  const canCaja = rol === 'ADMIN' || rol === 'CAJERO';

  return (
    <header className="sticky top-0 z-30 border-b border-sand-200 bg-white/95 backdrop-blur-sm shadow-2xs">
      <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3.5 sm:px-6">
        {/* Identidad de Marca */}
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight text-charcoal-900 leading-tight">
            La Bodega Verde
          </h1>
          <p className="text-xs sm:text-sm font-medium text-charcoal-600">Barranco, Lima</p>
        </div>

        {/* Selector de Vistas según Rol */}
        <nav className="flex items-center rounded-xl bg-sand-100 p-1.5 border border-sand-200/80">
          {canMesero && (
            <button
              onClick={() => onSelectTab('mesero')}
              className={`relative flex items-center justify-center rounded-lg px-4 sm:px-5 py-2 sm:py-2.5 text-sm sm:text-base font-semibold btn-action transition-all ${
                currentTab === 'mesero'
                  ? 'bg-white text-sage-800 shadow-sm'
                  : 'text-charcoal-700 hover:text-charcoal-900'
              }`}
            >
              <span>Mesero</span>
              {pedidosListosCount > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-amberPastel-200 px-2 py-0.5 text-xs font-bold text-amberPastel-800 animate-pulse">
                  {pedidosListosCount}
                </span>
              )}
            </button>
          )}

          {canCocina && (
            <button
              onClick={() => onSelectTab('cocina')}
              className={`flex items-center justify-center rounded-lg px-4 sm:px-5 py-2 sm:py-2.5 text-sm sm:text-base font-semibold btn-action transition-all ${
                currentTab === 'cocina'
                  ? 'bg-white text-sage-800 shadow-sm'
                  : 'text-charcoal-700 hover:text-charcoal-900'
              }`}
            >
              <span>Cocina</span>
            </button>
          )}

          {canCaja && (
            <button
              onClick={() => onSelectTab('caja')}
              className={`relative flex items-center justify-center rounded-lg px-4 sm:px-5 py-2 sm:py-2.5 text-sm sm:text-base font-semibold btn-action transition-all ${
                currentTab === 'caja'
                  ? 'bg-white text-sage-800 shadow-sm'
                  : 'text-charcoal-700 hover:text-charcoal-900'
              }`}
            >
              <span>Caja</span>
              {cuentasPendientesCount > 0 && (
                <span className="ml-2 inline-flex items-center justify-center rounded-full bg-sage-100 px-2 py-0.5 text-xs font-bold text-sage-800">
                  {cuentasPendientesCount}
                </span>
              )}
            </button>
          )}
        </nav>

        {/* Usuario activo y Cerrar Sesión */}
        <div className="flex items-center space-x-2">
          <div className="hidden sm:flex items-center space-x-2 rounded-xl border border-sand-200 bg-sand-50/90 px-3.5 py-2 text-xs sm:text-sm font-semibold text-charcoal-800">
            <span className="max-w-[150px] truncate">{currentUser?.nombre}</span>
            <span className="rounded-md bg-sage-100 px-2 py-0.5 text-[10px] font-bold text-sage-800">
              {currentUser?.rol}
            </span>
          </div>

          <button
            onClick={onLogout}
            title="Cerrar sesión"
            className="flex items-center space-x-1.5 rounded-xl border border-sand-200 bg-white px-3 py-2 text-xs sm:text-sm font-semibold text-charcoal-700 hover:bg-sand-100 hover:text-terracotta-600 btn-action transition-all"
          >
            <LogOut className="h-4 w-4" />
            <span className="hidden md:inline">Salir</span>
          </button>
        </div>
      </div>
    </header>
  );
};
