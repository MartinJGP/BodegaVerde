'use client';

import React from 'react';
import { CheckCircle2, AlertCircle, X } from 'lucide-react';

interface ToastProps {
  message: string;
  type?: 'success' | 'alert' | 'error';
  onClose: () => void;
}

export const NotificationToast: React.FC<ToastProps> = ({ message, type = 'success', onClose }) => {
  const isSuccess = type === 'success';
  const isAlert = type === 'alert';

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print fixed bottom-5 right-5 z-50 flex items-center space-x-3 rounded-2xl border bg-white dark:bg-slateSurface-800 px-4 py-3 shadow-lg animate-feedback border-sand-200 dark:border-slateSurface-600"
    >
      <div
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
          isSuccess
            ? 'bg-sage-100 dark:bg-sage-900/60 text-sage-700 dark:text-sage-300'
            : isAlert
            ? 'bg-amberPastel-100 dark:bg-amberPastel-900/60 text-amberPastel-700 dark:text-amberPastel-300'
            : 'bg-terracotta-100 dark:bg-terracotta-900/60 text-terracotta-700 dark:text-terracotta-300'
        }`}
      >
        {isSuccess ? (
          <CheckCircle2 className="h-4 w-4" />
        ) : (
          <AlertCircle className="h-4 w-4" />
        )}
      </div>
      <p className="text-xs sm:text-sm font-medium text-charcoal-900 dark:text-[#F0F2EF] max-w-xs">
        {message}
      </p>
      <button
        onClick={onClose}
        aria-label="Cerrar notificación"
        className="rounded-lg p-1 text-charcoal-500 dark:text-[#A8B0AB] hover:text-charcoal-800 dark:hover:text-[#F0F2EF] btn-action"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};
