'use client';
import { useCallback, useEffect, useState } from 'react';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';

interface Trabajador {
  id: string; numero: string | null; nombre: string; puesto: string | null; rol: string;
  sueldo_semanal: number | null; activo: boolean; user_id: string | null; pin_hash: string | null;
  horario: { nombre: string } | null;
}
interface Horario { id: string; nombre: string }

const VACIO = { nombre: '', numero: '', puesto: '', rol: 'operador', horarioId: '', sueldo: '', usuario: '', contrasena: '', pin: '', asistido: false };

export default function Trabajadores() {
  const { actual } = useSesion();
  const [lista, setLista] = useState<Trabajador[]>([]);
  const [horarios, setHorarios] = useState<Horario[]>([]);
  const [f, setF] = useState(VACIO);
  const [msg, setMsg] = useState('');
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(async () => {
    if (!actual) return;
    const [{ data: t }, { data: h }] = await Promise.all([
      supabase.from('trabajadores').select('id, numero, nombre, puesto, rol, sueldo_semanal, activo, user_id, pin_hash, horario:horarios(nombre)').eq('empresa_id', actual.empresa_id).order('nombre'),
      supabase.from('horarios').select('id, nombre').eq('empresa_id', actual.empresa_id).order('nombre'),
    ]);
    setLista((t ?? []) as unknown as Trabajador[]);
    setHorarios(h ?? []);
  }, [actual]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const crear = async () => {
    if (!actual) return;
    setGuardando(true);
    setMsg('');
    const { data: s } = await supabase.auth.getSession();
    const r = await fetch('/api/trabajadores', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${s.session?.access_token}` },
      body: JSON.stringify({
        empresaId: actual.empresa_id, nombre: f.nombre, numero: f.numero, puesto: f.puesto, rol: f.rol,
        horarioId: f.horarioId || undefined, sueldoSemanal: f.sueldo ? Number(f.sueldo) : undefined,
        usuario: f.usuario || undefined, contrasena: f.contrasena || undefined, pin: f.pin || undefined, checadoAsistido: f.asistido,
      }),
    });
    const j = await r.json();
    setGuardando(false);
    if (!r.ok) return setMsg(j.error ?? 'Error');
    setMsg(`Listo: ${f.nombre} dado de alta.${f.usuario ? ` Usuario para la app: ${f.usuario}` : ''}`);
    setF(VACIO);
    cargar();
  };

  const cambiarPin = async (t: Trabajador) => {
    const pin = prompt(`Nuevo PIN de 4 a 6 dígitos para ${t.nombre}`);
    if (!pin) return;
    const { error } = await supabase.rpc('asignar_pin', { p_trabajador: t.id, p_pin: pin });
    alert(error ? error.message : 'PIN actualizado');
    cargar();
  };

  const alternar = async (t: Trabajador) => {
    await supabase.from('trabajadores').update({ activo: !t.activo }).eq('id', t.id);
    cargar();
  };

  const cambiarHorario = async (t: Trabajador, horarioId: string) => {
    await supabase.from('trabajadores').update({ horario_id: horarioId || null }).eq('id', t.id);
    cargar();
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Trabajadores</h1>
      <div className="tarjeta space-y-3">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <input className="input md:col-span-2" placeholder="Nombre completo *" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} />
          <input className="input" placeholder="Número de empleado" value={f.numero} onChange={(e) => setF({ ...f, numero: e.target.value })} />
          <input className="input" placeholder="Puesto" value={f.puesto} onChange={(e) => setF({ ...f, puesto: e.target.value })} />
          <select className="input" value={f.rol} onChange={(e) => setF({ ...f, rol: e.target.value })}>
            <option value="ayudante">Ayudante</option><option value="operador">Operador</option><option value="administrativo">Administrativo</option>
            <option value="administrador">Administrador</option><option value="direccion">Dirección</option>
          </select>
          <select className="input" value={f.horarioId} onChange={(e) => setF({ ...f, horarioId: e.target.value })}>
            <option value="">Horario…</option>
            {horarios.map((h) => <option key={h.id} value={h.id}>{h.nombre}</option>)}
          </select>
          <input className="input" placeholder="Sueldo semanal $" inputMode="decimal" value={f.sueldo} onChange={(e) => setF({ ...f, sueldo: e.target.value })} />
          <input className="input" placeholder="PIN para checar en tienda" inputMode="numeric" maxLength={6} value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value })} />
        </div>
        <p className="text-sm text-stone-600">Si el trabajador tiene celular, crea su usuario para la app. Si no, déjalo vacío y checará en la tienda con su PIN.</p>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <input className="input" placeholder="Usuario (ej. juan.perez)" autoComplete="off" value={f.usuario} onChange={(e) => setF({ ...f, usuario: e.target.value })} />
          <input className="input" placeholder="Contraseña (8+ caracteres)" autoComplete="new-password" value={f.contrasena} onChange={(e) => setF({ ...f, contrasena: e.target.value })} />
          <label className="flex items-center gap-2 text-sm md:col-span-2">
            <input type="checkbox" checked={f.asistido} onChange={(e) => setF({ ...f, asistido: e.target.checked })} />
            Puede checar a otros (encargado de tienda)
          </label>
        </div>
        <button className="btn" disabled={!f.nombre.trim() || guardando} onClick={crear}>{guardando ? 'Guardando…' : 'Dar de alta'}</button>
        {msg && <p className="text-sm">{msg}</p>}
      </div>

      <div className="tarjeta overflow-x-auto">
        <table className="tabla">
          <thead><tr><th>No.</th><th>Nombre</th><th>Puesto</th><th>Rol</th><th>Horario</th><th>Sueldo</th><th>App</th><th>PIN</th><th>Activo</th></tr></thead>
          <tbody>
            {lista.map((t) => (
              <tr key={t.id} className={t.activo ? '' : 'opacity-50'}>
                <td>{t.numero}</td>
                <td className="font-medium">{t.nombre}</td>
                <td>{t.puesto}</td>
                <td>{t.rol}</td>
                <td>
                  <select className="input w-auto py-1" value={horarios.find((h) => h.nombre === t.horario?.nombre)?.id ?? ''} onChange={(e) => cambiarHorario(t, e.target.value)}>
                    <option value="">—</option>
                    {horarios.map((h) => <option key={h.id} value={h.id}>{h.nombre}</option>)}
                  </select>
                </td>
                <td>{t.sueldo_semanal != null ? `$${t.sueldo_semanal.toLocaleString('es-MX')}` : ''}</td>
                <td>{t.user_id ? 'Sí' : 'Tienda'}</td>
                <td><button className="text-sky-800 underline" onClick={() => cambiarPin(t)}>{t.pin_hash ? 'Cambiar' : 'Asignar'}</button></td>
                <td><button className="btn-sec py-1" onClick={() => alternar(t)}>{t.activo ? 'Sí' : 'No'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
