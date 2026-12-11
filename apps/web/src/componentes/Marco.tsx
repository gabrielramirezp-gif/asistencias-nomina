'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { esAdmin, esStaff, useSesion } from '@/lib/sesion';
import { supabase, usuarioACorreo } from '@/lib/supabase';

const MENU = [
  { href: '/semana', titulo: 'Semana', staff: true },
  { href: '/checadas', titulo: 'Checadas', staff: true },
  { href: '/proyectos', titulo: 'Proyectos', staff: true },
  { href: '/trabajadores', titulo: 'Trabajadores', admin: true },
  { href: '/sitios', titulo: 'Sitios', admin: true },
];

function Login() {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState('');
  return (
    <form
      className="tarjeta mx-auto mt-24 w-full max-w-sm space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        const { error } = await supabase.auth.signInWithPassword({ email: usuarioACorreo(usuario), password: clave });
        if (error) setError('Usuario o contraseña incorrectos.');
      }}
    >
      <h1 className="text-2xl font-bold">Asistencias y nómina</h1>
      <input className="input" placeholder="Correo o usuario" value={usuario} onChange={(e) => setUsuario(e.target.value)} />
      <input className="input" type="password" placeholder="Contraseña" value={clave} onChange={(e) => setClave(e.target.value)} />
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button className="btn w-full">Entrar</button>
    </form>
  );
}

export function Marco({ children }: { children: ReactNode }) {
  const { sesion, membresias, actual, elegirEmpresa } = useSesion();
  const ruta = usePathname();

  if (sesion === undefined) return <p className="p-8 text-stone-500">Cargando…</p>;
  if (!sesion) return <Login />;
  if (!actual)
    return (
      <div className="p-8">
        <p>Tu usuario no tiene acceso a ninguna empresa.</p>
        <button className="btn-sec mt-4" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
      </div>
    );
  if (!esStaff(actual.rol))
    return (
      <div className="p-8">
        <p>El panel es para administración y dirección. Usa la app del celular para checar.</p>
        <button className="btn-sec mt-4" onClick={() => supabase.auth.signOut()}>Cerrar sesión</button>
      </div>
    );

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex flex-wrap items-center gap-4 border-b border-stone-200 bg-white px-6 py-3">
        <strong className="mr-4">Asistencias</strong>
        {MENU.filter((m) => (m.admin ? esAdmin(actual.rol) : true)).map((m) => (
          <Link key={m.href} href={m.href} className={ruta?.startsWith(m.href) ? 'font-semibold text-sky-900 underline' : 'text-stone-600 hover:text-stone-900'}>
            {m.titulo}
          </Link>
        ))}
        <div className="ml-auto flex items-center gap-3">
          {membresias.length > 1 ? (
            <select className="input w-auto" value={actual.empresa_id} onChange={(e) => elegirEmpresa(e.target.value)}>
              {membresias.map((m) => (
                <option key={m.empresa_id} value={m.empresa_id}>{m.empresa.nombre}</option>
              ))}
            </select>
          ) : (
            <span className="text-stone-600">{actual.empresa.nombre}</span>
          )}
          <span className="rounded bg-stone-100 px-2 py-1 text-xs uppercase text-stone-600">{actual.rol}</span>
          <button className="text-sm text-stone-500 hover:underline" onClick={() => supabase.auth.signOut()}>Salir</button>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 p-6">{children}</main>
    </div>
  );
}
