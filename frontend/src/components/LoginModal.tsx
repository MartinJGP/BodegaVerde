'use client';

import React, { useState } from 'react';
import { api } from '@/lib/api';
import { Rol } from '@/types';

interface LoginModalProps {
  onLoginSuccess: (payload: {
    access_token: string;
    usuario: { id: number; nombre: string; rol: Rol };
  }) => void;
}

export const LoginModal: React.FC<LoginModalProps> = ({ onLoginSuccess }) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
    <div className="min-h-screen bg-sand-50 flex items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-2xl border border-sand-200 bg-white p-7 shadow-sm animate-feedback">
        <div className="text-center pb-4 border-b border-sand-100">
          <h1 className="text-xl font-bold tracking-tight text-charcoal-900">
            La Bodega Verde
          </h1>
          <p className="text-xs font-medium text-charcoal-500 mt-0.5">
            Barranco, Lima · Inicio de Sesión
          </p>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-terracotta-50 p-3 text-xs font-medium text-terracotta-700 border border-terracotta-100">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-3.5">
          <div>
            <label className="block text-xs font-semibold text-charcoal-700 mb-1">
              Correo Electrónico
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="usuario@bodegaverde.pe"
              className="w-full rounded-xl border border-sand-200 px-3.5 py-2.5 text-xs sm:text-sm text-charcoal-900 placeholder:text-charcoal-400 focus:border-sage-500 focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-charcoal-700 mb-1">
              Contraseña
            </label>
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full rounded-xl border border-sand-200 px-3.5 py-2.5 text-xs sm:text-sm text-charcoal-900 placeholder:text-charcoal-400 focus:border-sage-500 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-sage-600 py-2.5 text-xs sm:text-sm font-semibold text-white hover:bg-sage-700 disabled:opacity-50 btn-action shadow-xs transition-all"
          >
            {loading ? 'Validando acceso...' : 'Iniciar Sesión'}
          </button>
        </form>

        {/* Acceso Rápido por Rol */}
        <div className="mt-6 pt-4 border-t border-sand-100">
          <p className="text-[11px] font-semibold text-charcoal-500 mb-2.5 text-center">
            Cuentas por Rol (Sesión 24h):
          </p>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickLogin('admin@bodegaverde.pe')}
              className="rounded-xl border border-sage-200 bg-sage-50 py-2 text-xs font-semibold text-sage-800 hover:bg-sage-100 btn-action transition-all"
            >
              Admin (Todo)
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickLogin('mesero@bodegaverde.pe')}
              className="rounded-xl border border-sand-200 bg-sand-50 py-2 text-xs font-medium text-charcoal-800 hover:bg-sand-100 btn-action transition-all"
            >
              Mesero
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickLogin('cocina@bodegaverde.pe')}
              className="rounded-xl border border-sand-200 bg-sand-50 py-2 text-xs font-medium text-charcoal-800 hover:bg-sand-100 btn-action transition-all"
            >
              Cocina
            </button>
            <button
              type="button"
              disabled={loading}
              onClick={() => handleQuickLogin('caja@bodegaverde.pe')}
              className="rounded-xl border border-sand-200 bg-sand-50 py-2 text-xs font-medium text-charcoal-800 hover:bg-sand-100 btn-action transition-all"
            >
              Caja
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
