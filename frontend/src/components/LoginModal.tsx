'use client';

import React, { useState } from 'react';
import { Leaf, Eye, EyeOff, Sun, Moon } from 'lucide-react';
import { api } from '@/lib/api';
import { Rol } from '@/types';

interface LoginModalProps {
  isDark: boolean;
  onToggleTheme: () => void;
  onLoginSuccess: (payload: {
    access_token: string;
    usuario: { id: number; nombre: string; rol: Rol };
  }) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isDark,
  onToggleTheme,
  onLoginSuccess,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    try {
      const res = await api.login(email.trim(), password);
      onLoginSuccess({
        access_token: res.access_token,
        usuario: {
          id: res.usuario.id,
          nombre: res.usuario.nombre,
          rol: res.usuario.rol as Rol,
        },
      });
    } catch (err: any) {
      setError(err.message || 'Credenciales inválidas');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickLogin = async (userEmail: string) => {
    setEmail(userEmail);
    setPassword('password123');
    setLoading(true);
    setError(null);

    try {
      const res = await api.login(userEmail, 'password123');
      onLoginSuccess({
        access_token: res.access_token,
        usuario: {
          id: res.usuario.id,
          nombre: res.usuario.nombre,
          rol: res.usuario.rol as Rol,
        },
      });
    } catch (err: any) {
      setError(err.message || 'Error al autenticar');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-sand-50 dark:bg-slateSurface-900 flex flex-col items-center justify-center p-4 transition-colors">
      {/* Botón flotante de tema */}
      <div className="fixed top-4 right-4">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo gris oscuro'}
          className="flex h-10 items-center space-x-2 rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 px-3.5 text-xs font-semibold text-charcoal-700 dark:text-[#D5DCD7] shadow-2xs hover:bg-sand-100 dark:hover:bg-slateSurface-700 btn-action transition-all"
        >
          {isDark ? (
            <>
              <Sun className="h-4 w-4 text-amberPastel-400" />
              <span>Claro</span>
            </>
          ) : (
            <>
              <Moon className="h-4 w-4" />
              <span>Gris oscuro</span>
            </>
          )}
        </button>
      </div>

      <div className="w-full max-w-sm rounded-2xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-800 p-7 sm:p-8 shadow-sm animate-feedback">
        <div className="flex flex-col items-center text-center pb-5 border-b border-sand-100 dark:border-slateSurface-600">
          <span className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-sage-100 dark:bg-sage-900/60 text-sage-700 dark:text-sage-300 border border-sage-200 dark:border-sage-700/40">
            <Leaf className="h-6 w-6" />
          </span>
          <h1 className="text-xl font-bold tracking-tight text-charcoal-900 dark:text-[#F0F2EF]">
            La Bodega Verde
          </h1>
          <p className="text-xs font-medium text-charcoal-500 dark:text-[#A8B0AB] mt-1">
            Barranco, Lima · Acceso al Sistema
          </p>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-terracotta-50 dark:bg-terracotta-900/40 p-3 text-xs font-medium text-terracotta-700 dark:text-terracotta-200 border border-terracotta-200 dark:border-terracotta-700/50">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label
              htmlFor="login-email"
              className="block text-xs font-semibold text-charcoal-700 dark:text-[#D5DCD7] mb-1.5"
            >
              Correo Electrónico
            </label>
            <input
              id="login-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usuario@bodegaverde.pe"
              className="w-full min-h-[44px] rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 px-3.5 py-2.5 text-sm text-charcoal-900 dark:text-[#F0F2EF] placeholder:text-charcoal-400 dark:placeholder:text-[#8E9791] focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
            />
          </div>

          <div>
            <label
              htmlFor="login-password"
              className="block text-xs font-semibold text-charcoal-700 dark:text-[#D5DCD7] mb-1.5"
            >
              Contraseña
            </label>
            <div className="relative">
              <input
                id="login-password"
                type={showPassword ? 'text' : 'password'}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full min-h-[44px] rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-white dark:bg-slateSurface-700 px-3.5 pr-11 py-2.5 text-sm text-charcoal-900 dark:text-[#F0F2EF] placeholder:text-charcoal-400 dark:placeholder:text-[#8E9791] focus:border-sage-500 focus:outline-none focus:ring-2 focus:ring-sage-500/20"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Ver contraseña'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-charcoal-500 dark:text-[#A8B0AB] hover:text-charcoal-800 dark:hover:text-[#F0F2EF]"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full min-h-[46px] rounded-xl bg-sage-600 hover:bg-sage-700 dark:bg-sage-600 dark:hover:bg-sage-500 py-2.5 text-sm font-semibold text-white disabled:opacity-50 btn-action shadow-xs transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sage-400"
          >
            {loading ? 'Validando acceso...' : 'Iniciar Sesión'}
          </button>
        </form>

        {/* Acceso Rápido por Rol */}
        <div className="mt-6 pt-5 border-t border-sand-100 dark:border-slateSurface-600">
          <p className="text-[11px] font-semibold text-charcoal-500 dark:text-[#A8B0AB] mb-2.5 text-center">
            Acceso rápido por rol (Sesión 24h)
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickLogin('admin@bodegaverde.pe')}
              className="min-h-[40px] rounded-xl border border-sage-200 dark:border-sage-700/50 bg-sage-50 dark:bg-sage-900/40 px-3 py-2 text-xs font-semibold text-sage-800 dark:text-sage-300 hover:bg-sage-100 dark:hover:bg-sage-900/60 btn-action transition-all"
            >
              Admin (Todo)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickLogin('mesero@bodegaverde.pe')}
              className="min-h-[40px] rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 px-3 py-2 text-xs font-semibold text-charcoal-800 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action transition-all"
            >
              Mesero
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickLogin('cocina@bodegaverde.pe')}
              className="min-h-[40px] rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 px-3 py-2 text-xs font-semibold text-charcoal-800 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action transition-all"
            >
              Cocina
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickLogin('caja@bodegaverde.pe')}
              className="min-h-[40px] rounded-xl border border-sand-200 dark:border-slateSurface-600 bg-sand-50 dark:bg-slateSurface-700 px-3 py-2 text-xs font-semibold text-charcoal-800 dark:text-[#E2E6E3] hover:bg-sand-100 dark:hover:bg-slateSurface-600 btn-action transition-all"
            >
              Caja
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
