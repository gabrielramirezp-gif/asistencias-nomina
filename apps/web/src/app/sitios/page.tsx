'use client';
import { useCallback, useEffect, useState } from 'react';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';

interface Sitio { id: string; nombre: string; tipo: string; direccion: string | null; lat: number | null; lng: number | null; radio_m: number; activo: boolean }

export default function Sitios() {
  const { actual } = useSesion();
  const [lista, setLista] = useState<Sitio[]>([]);
  const [form, setForm] = useState({ nombre: '', tipo: 'taller', direccion: '', coords: '', radio: '150' });
  const [error, setError] = useState('');

  const cargar = useCallback(async () => {
    if (!actual) return;
    const { data } = await supabase.from('sitios').select('*').eq('empresa_id', actual.empresa_id).order('nombre');
    setLista(data ?? []);
  }, [actual]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const crear = async () => {
    if (!actual) return;
    setError('');
    // Acepta "32.5149, -117.0382" copiado de Google Maps.
    const m = form.coords.match(/(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)/);
    if (!m) return setError('Pega las coordenadas como aparecen en Google Maps, por ejemplo 32.5149, -117.0382');
    const { error } = await supabase.from('sitios').insert({
      empresa_id: actual.empresa_id,
      nombre: form.nombre.trim(),
      tipo: form.tipo,
      direccion: form.direccion.trim() || null,
      lat: Number(m[1]),
      lng: Number(m[2]),
      radio_m: Number(form.radio) || 150,
    });
    if (error) return setError(error.message);
    setForm({ nombre: '', tipo: 'taller', direccion: '', coords: '', radio: '150' });
    cargar();
  };

  const alternar = async (s: Sitio) => {
    await supabase.from('sitios').update({ activo: !s.activo }).eq('id', s.id);
    cargar();
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Sitios y geocercas</h1>
      <p className="text-stone-600">Cada checada se compara con el sitio más cercano. Si está más lejos que el radio, queda marcada “fuera de zona”. Para una obra nueva, da de alta la obra con sus coordenadas.</p>
      <div className="tarjeta grid grid-cols-2 gap-3 md:grid-cols-5">
        <input className="input" placeholder="Nombre *" value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} />
        <select className="input" value={form.tipo} onChange={(e) => setForm({ ...form, tipo: e.target.value })}>
          <option value="taller">Taller</option><option value="tienda">Tienda</option><option value="obra">Obra</option><option value="oficina">Oficina</option>
        </select>
        <input className="input md:col-span-2" placeholder="Coordenadas (de Google Maps) *" value={form.coords} onChange={(e) => setForm({ ...form, coords: e.target.value })} />
        <input className="input" placeholder="Radio en metros" inputMode="numeric" value={form.radio} onChange={(e) => setForm({ ...form, radio: e.target.value })} />
        <input className="input col-span-2 md:col-span-4" placeholder="Dirección" value={form.direccion} onChange={(e) => setForm({ ...form, direccion: e.target.value })} />
        <button className="btn" onClick={crear} disabled={!form.nombre.trim() || !form.coords.trim()}>Agregar</button>
        {error && <p className="col-span-2 text-sm text-red-700 md:col-span-5">{error}</p>}
      </div>
      <div className="tarjeta">
        <table className="tabla">
          <thead><tr><th>Sitio</th><th>Tipo</th><th>Ubicación</th><th>Radio</th><th>Activo</th></tr></thead>
          <tbody>
            {lista.map((s) => (
              <tr key={s.id}>
                <td className="font-medium">{s.nombre}<div className="text-xs text-stone-500">{s.direccion}</div></td>
                <td>{s.tipo}</td>
                <td>{s.lat != null && <a className="text-sky-800 underline" target="_blank" href={`https://maps.google.com/?q=${s.lat},${s.lng}`}>Ver mapa</a>}</td>
                <td>{s.radio_m} m</td>
                <td><button className="btn-sec py-1" onClick={() => alternar(s)}>{s.activo ? 'Sí' : 'No'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
