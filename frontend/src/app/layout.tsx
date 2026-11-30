import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'La Bodega Verde — Sistema de Comandas y Caja',
  description: 'Sistema web gastronómico para gestión de salón, cocina y facturación',
  icons: {
    icon: [
      { url: '/favicon.ico?v=2', sizes: 'any' },
      { url: '/icon.png?v=2', type: 'image/png', sizes: '512x512' },
    ],
    shortcut: '/favicon.ico?v=2',
    apple: '/icon.png?v=2',
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" suppressHydrationWarning>
      <body className="min-h-screen bg-sand-50 dark:bg-slateSurface-900 text-charcoal-900 dark:text-[#F0F2EF] antialiased selection:bg-sage-200 selection:text-sage-900">
        {children}
      </body>
    </html>
  );
}
