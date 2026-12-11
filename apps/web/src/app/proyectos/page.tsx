'use client';
import { useCallback, useEffect, useState } from 'react';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';

interface Proyecto {
  id: string;
  clave: string | null;
  nombre: string;
  material: string | null;
  pies_cuadrados: number | null;
  cotizado_mano_obra: number | null;
  cotizado_insumos: number | null;
  estado: string;
  cliente: { nombre: string } | null;
}

const ESTADOS = ['cotizado', 'activo', 'pausado', 'terminado', 'cancelado'];

export default function Proyectos() {
  const { actual } = useSesion();
  const [lista, setLista] = useState<Proyecto[]>([]);
  const [form, setForm] = useState({ clave: '', nombre: '', cliente: '', material: '', pies: '', mo: '', ins: '' });
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    if (!actual) return;
    const { data } = await supabase
      .from('proyectos')
      .select('id, clave, nombre, material, pies_cuadrados, cotizado_mano_obra, cotizado_insumos, estado, cliente:clientes(nombre)')
      .eq('empresa_id', actual.empresa_id)
      .order('creado_en', { ascending: false });
    setLista((data ?? []) as unknown as Proyecto[]);
  }, [actual]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const crear = async () => {
    if (!actual || !form.nombre.trim()) return;
    setError('');
    let clienteId: string | null = null;
    if (form.cliente.trim()) {
      const { data: c, error: e1 } = await supabase
        .from('clientes')
        .insert({ empresa_id: actual.empresa_id, nombre: form.cliente.trim() })
        .select('id')
        .single();
      if (e1) return setError(e1.message);
      clienteId = c.id;
    }
    const num = (v: string) => (v.trim() ? Number(v) : null);
    const { error: e2 } = await supabase.from('proyectos').insert({
      empresa_id: actual.empresa_id,
      clave: form.clave.trim() || null,
      nombre: form.nombre.trim(),
      cliente_id: clienteId,
      material: form.material.trim() || null,
      pies_cuadrados: num(form.pies),
      cotizado_mano_obra: num(form.mo),
      cotizado_insumos: num(form.ins),
    });
    if (e2) return setError(e2.message);
    setForm({ clave: '', nombre: '', cliente: '', material: '', pies: '', mo: '', ins: '' });
    cargar();
  };

  const cambiarEstado = async (id: string, estado: string) => {
    await supabase.from('proyectos').update({ estado }).eq('id', id);
    cargar();
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Proyectos</h1>
      <div className="tarjeta grid grid-cols-2 gap-3 md:grid-cols-4">
        <input className="input" placeholder="Clave" value={form.clave} onChange={(e) => setForm({ ...form, clave: e.target.value })} />
        <input className="input md:col-span-2" placeholder="Nombre del proyecto *" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        <input className="input" placeholder="Cliente" value={form.cliente} onChange={(e) => setForm({ ...form, cliente: e.target.value })} />
        <input className="input" placeholder="Material" value={form.material} onChange={(e) => setForm({ ...form, material: e.target.value })} />
        <input className="input" placeholder="Pies cuadrados" inputMode="decimal" value={form.pies} onChange={(e) => setForm({ ...form, pies: e.target.value })} />
        <input className="input" placeholder="Cotizado mano de obra $" inputMode="decimal" value={form.mo} onChange={(e) => setForm({ ...form, mo: e.target.value })} />
        <input className="input" placeholder="Cotizado insumos $" inputMode="decimal" value={form.ins} onChange={(e) => setForm({ ...form, ins: e.target.value })} />
        <button className="btn md:col-span-4" onClick={crear} disabled={!form.nombre.trim()}>Agregar proyecto</button>
        {error && <p className="text-sm text-red-700 md:col-span-4">{error}</p>}
      </div>
      <div className="tarjeta overflow-x-auto">
        <table className="tabla">
          <thead>
            <tr><th>Clave</th><th>Proyecto</th><th>Cliente</th><th>Material</th><th>ft²</th><th>Cotizado MO</th><th>Estado</th></tr>
          </thead>
          <tbody>
            {lista.map((p) => (
              <tr key={p.id}>
                <td>{p.clave}</td>
                <td className="font-medium">{p.nombre}</td>
                <td>{p.cliente?.nombre}</td>
                <td>{p.material}</td>
                <td>{p.pies_cuadrados}</td>
                <td>{p.cotizado_mano_obra != null ? `$${p.cotizado_mano_obra.toLocaleString('es-MX')}` : ''}</td>
                <td>
                  <select className="input w-auto py-1" value={p.estado} onChange={(e) => cambiarEstado(p.id, e.target.value)}>
                    {ESTADOS.map((e) => <option key={e}>{e}</option>)}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-3 text-sm text-stone-500">Solo los proyectos en estado “activo” aparecen en la app de checado.</p>
      </div>
    </div>
  );
}
