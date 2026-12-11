'use client';
import { useCallback, useEffect, useState } from 'react';
import { horaLocal } from '@/lib/csv';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';

interface Fila {
  id: string; tipo: string; ocurrido_en: string; recibido_en: string; fuera_zona: boolean; distancia_m: number | null;
  ubicacion_simulada: boolean; reloj_sospechoso: boolean; origen: string; anulada: boolean; anulada_motivo: string | null;
  motivo_cambio: string | null; nota: string | null; foto_path: string | null; lat: number | null; lng: number | null;
  trabajador: { nombre: string } | null; proyecto: { nombre: string } | null; sitio: { nombre: string } | null;
}

const TIPO: Record<string, string> = { entrada: 'Entrada', salida: 'Salida', inicio_descanso: 'Sale a descanso', fin_descanso: 'Regresa', cambio_proyecto: 'Cambio de proyecto' };

export default function Checadas() {
  const { actual } = useSesion();
  const tz = actual?.empresa.zona_horaria ?? 'America/Tijuana';
  const [fecha, setFecha] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Tijuana' }));
  const [filas, setFilas] = useState<Fila[]>([]);
  const [foto, setFoto] = useState<string | null>(null);

  const cargar = useCallback(async () => {
    if (!actual) return;
    // Rango amplio en UTC; se filtra por fecha local abajo.
    const desde = new Date(`${fecha}T00:00:00Z`); desde.setUTCHours(desde.getUTCHours() - 14);
    const hasta = new Date(`${fecha}T23:59:59Z`); hasta.setUTCHours(hasta.getUTCHours() + 14);
    const { data } = await supabase
      .from('checadas')
      .select('id, tipo, ocurrido_en, recibido_en, fuera_zona, distancia_m, ubicacion_simulada, reloj_sospechoso, origen, anulada, anulada_motivo, motivo_cambio, nota, foto_path, lat, lng, trabajador:trabajadores(nombre), proyecto:proyectos(nombre), sitio:sitios(nombre)')
      .eq('empresa_id', actual.empresa_id)
      .gte('ocurrido_en', desde.toISOString())
      .lte('ocurrido_en', hasta.toISOString())
      .order('ocurrido_en');
    const f = ((data ?? []) as unknown as Fila[]).filter((c) => new Date(c.ocurrido_en).toLocaleDateString('en-CA', { timeZone: tz }) === fecha);
    f.sort((a, b) => (a.trabajador?.nombre ?? '').localeCompare(b.trabajador?.nombre ?? '') || a.ocurrido_en.localeCompare(b.ocurrido_en));
    setFilas(f);
  }, [actual, fecha, tz]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  const verFoto = async (path: string) => {
    const { data } = await supabase.storage.from('selfies').createSignedUrl(path, 300);
    setFoto(data?.signedUrl ?? null);
  };

  const anular = async (c: Fila) => {
    const motivo = prompt('Motivo para anular esta checada (queda en bitácora):');
    if (!motivo) return;
    const { error } = await supabase.rpc('anular_checada', { p_id: c.id, p_motivo: motivo });
    if (error) alert(error.message);
    cargar();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <h1 className="text-2xl font-bold">Checadas</h1>
        <input type="date" className="input w-auto" value={fecha} onChange={(e) => setFecha(e.target.value)} />
      </div>
      <div className="tarjeta overflow-x-auto">
        <table className="tabla">
          <thead><tr><th>Trabajador</th><th>Hora</th><th>Tipo</th><th>Proyecto / motivo</th><th>Lugar</th><th>Foto</th><th>Avisos</th><th></th></tr></thead>
          <tbody>
            {filas.length === 0 && <tr><td colSpan={8} className="text-stone-500">Sin checadas este día.</td></tr>}
            {filas.map((c) => (
              <tr key={c.id} className={c.anulada ? 'line-through opacity-50' : ''}>
                <td className="font-medium">{c.trabajador?.nombre}</td>
                <td>{horaLocal(c.ocurrido_en, tz)}</td>
                <td>{TIPO[c.tipo]}</td>
                <td>{c.proyecto?.nombre}{c.motivo_cambio && <div className="text-xs text-stone-500">{c.motivo_cambio}{c.nota ? `: ${c.nota}` : ''}</div>}</td>
                <td>
                  {c.sitio?.nombre ?? (c.lat != null ? `${Math.round(c.distancia_m ?? 0)} m del sitio` : 'Sin GPS')}
                  {c.lat != null && <a className="ml-2 text-xs text-sky-800 underline" target="_blank" href={`https://maps.google.com/?q=${c.lat},${c.lng}`}>mapa</a>}
                </td>
                <td>{c.foto_path ? <button className="text-sky-800 underline" onClick={() => verFoto(c.foto_path!)}>Ver</button> : '—'}</td>
                <td className="space-x-1 text-xs">
                  {c.fuera_zona && <span className="rounded bg-amber-100 px-2 py-0.5 text-amber-800">Fuera de zona</span>}
                  {c.ubicacion_simulada && <span className="rounded bg-red-100 px-2 py-0.5 text-red-800">GPS simulado</span>}
                  {c.reloj_sospechoso && <span className="rounded bg-red-100 px-2 py-0.5 text-red-800">Reloj</span>}
                  {c.origen === 'asistido' && <span className="rounded bg-stone-100 px-2 py-0.5">Tienda</span>}
                  {c.anulada && <span title={c.anulada_motivo ?? ''}>Anulada</span>}
                </td>
                <td>{!c.anulada && <button className="text-xs text-red-700 underline" onClick={() => anular(c)}>Anular</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {foto && (
        <div className="fixed inset-0 flex items-center justify-center bg-black/70" onClick={() => setFoto(null)}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={foto} alt="Selfie" className="max-h-[80vh] rounded-xl" />
        </div>
      )}
    </div>
  );
}
