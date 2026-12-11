import type { Metadata } from 'next';
import { Marco } from '@/componentes/Marco';
import { ProveedorSesion } from '@/lib/sesion';
import './globals.css';

export const metadata: Metadata = {
  title: 'Asistencias y nómina',
  description: 'Panel de administración de checadas, proyectos y nómina',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="es" className="h-full antialiased">
      <body className="min-h-full bg-stone-100 text-stone-900">
        <ProveedorSesion>
          <Marco>{children}</Marco>
        </ProveedorSesion>
      </body>
    </html>
  );
}
