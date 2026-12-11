'use client';
import { resumenSemana, semanaDeNomina, sumarDias, SIN_PROYECTO, type Checada, type Horario, type ParametrosLegales, type ResumenSemana } from '@asistencias/core';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { descargarCsv, fechaHoraLocal } from '@/lib/csv';
import { useSesion } from '@/lib/sesion';
import { supabase } from '@/lib/supabase';

interface TrabajadorBD {
  id: string;
  nombre: string;
  numero: string | null;
  horario: { dias: Horario['dias']; descansos: Horario['descansos']; descanso_cuenta_como_jornada: boolean; tolerancia_min: number } | null;
}
interface ChecadaBD {
  id: string; trabajador_id: string; tipo: Checada['tipo']; ocurrido_en: string; proyecto_id: string | null; motivo_cambio: string | null;
  anulada: boolean; fuera_zona: boolean; reloj_sospechoso: boolean; origen: string; lat: number | null; lng: number | null; recibido_en: string;
}
interface Periodo { id: string; estado: string; aprobado_en: string | null }
interface FilaResumen { t: TrabajadorBD; r: ResumenSemana | null; aprobado: boolean }

const ALERTA: Record<string, string> = {
  sin_salida: 'Sin salida', secuencia_invalida: 'Secuencia rara', descanso_no_registrado: 'Descanso no checado', fuera_zona: 'Fuera de zona',
  reloj_sospechoso: 'Reloj', retardo: 'Retardo', falta: 'Falta', jornada_mayor_12h: '+12 h', extra_diaria_mayor_limite: 'Extra diaria',
  extra_en_demasiados_dias: 'Extra en +4 días', extra_triple: 'Extra triple', excede_limite_legal_extra: 'Excede límite legal',
};

const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Tijuana' });

export default function Semana() {
  const { actual } = useSesion();
  const tz = actual?.empresa.zona_horaria ?? 'America/Tijuana';
  const [ref, setRef] = useState(() => sumarDias(hoy(), -7));
  const sem = semanaDeNomina(ref, actual?.empresa.dia_corte ?? 4);
  const [filas, setFilas] = useState<FilaResumen[]>([]);
  const [checadas, setChecadas] = useState<ChecadaBD[]>([]);
  const [proyectos, setProyectos] = useState<Record<string, string>>({});
  const [periodo, setPeriodo] = useState<Periodo | null>(null);
  const [abierto, setAbierto] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [cargando, setCargando] = useState(false);

  const cargar = useCallback(async () => {
    if (!actual) return;
    setCargando(true);
    const e = actual.empresa_id;
    const desde = `${sumarDias(sem.inicio, -1)}T00:00:00Z`;
    const hasta = `${sumarDias(sem.fin, 2)}T00:00:00Z`;
    const anio = Number(sem.fin.slice(0, 4));
    const [{ data: ts }, { data: cs }, { data: ps }, { data: par }, { data: inc }, { data: per }] = await Promise.all([
      supabase.from('trabajadores').select('id, nombre, numero, horario:horarios(dias, descansos, descanso_cuenta_como_jornada, tolerancia_min)').eq('empresa_id', e).eq('activo', true).order('nombre'),
      supabase.from('checadas').select('id, trabajador_id, tipo, ocurrido_en, proyecto_id, motivo_cambio, anulada, fuera_zona, reloj_sospechoso, origen, lat, lng, recibido_en').eq('empresa_id', e).gte('ocurrido_en', desde).lt('ocurrido_en', hasta).order('ocurrido_en'),
      supabase.from('proyectos').select('id, nombre').eq('empresa_id', e),
      supabase.from('parametros_legales').select('*').eq('anio', anio).maybeSingle(),
      supabase.from('incidencias').select('trabajador_id, fecha, tipo, justificada').eq('empresa_id', e).gte('fecha', sem.inicio).lte('fecha', sem.fin),
      supabase.from('periodos').select('id, estado, aprobado_en').eq('empresa_id', e).eq('inicio', sem.inicio).maybeSingle(),
    ]);
    const parametros: ParametrosLegales = par
      ? { topeSemanalHoras: Number(par.tope_semanal_horas), extraDoblesSemana: Number(par.extra_dobles_semana), extraMaxDiarias: Number(par.extra_max_diarias), extraMaxDiasSemana: par.extra_max_dias_semana }
      : { topeSemanalHoras: 48, extraDoblesSemana: 9, extraMaxDiarias: 4, extraMaxDiasSemana: 4 };

    let aprobados = new Set<string>();
    if (per) {
      const { data: pt } = await supabase.from('periodo_trabajador').select('trabajador_id, aprobado').eq('periodo_id', per.id);
      aprobados = new Set((pt ?? []).filter((x) => x.aprobado).map((x) => x.trabajador_id));
    }

    const lista = (ts ?? []) as unknown as TrabajadorBD[];
    const chs = (cs ?? []) as ChecadaBD[];
    setChecadas(chs);
    setProyectos(Object.fromEntries((ps ?? []).map((p) => [p.id, p.nombre])));
    setPeriodo(per);
    setFilas(
      lista.map((t) => {
        if (!t.horario) return { t, r: null, aprobado: aprobados.has(t.id) };
        const horario: Horario = { dias: t.horario.dias, descansos: t.horario.descansos, descansoCuentaComoJornada: t.horario.descanso_cuenta_como_jornada, toleranciaMin: t.horario.tolerancia_min };
        const r = resumenSemana({
          checadas: chs.filter((c) => c.trabajador_id === t.id).map((c) => ({
            id: c.id, tipo: c.tipo, ocurridoEn: c.ocurrido_en, proyectoId: c.proyecto_id, motivoCambio: c.motivo_cambio,
            anulada: c.anulada, fueraZona: c.fuera_zona, relojSospechoso: c.reloj_sospechoso,
          })),
          horario,
          parametros,
          tz,
          inicio: sem.inicio,
          fin: sem.fin,
          incidencias: (inc ?? []).filter((i) => i.trabajador_id === t.id),
        });
        return { t, r, aprobado: aprobados.has(t.id) };
      }),
    );
    setCargando(false);
  }, [actual, sem.inicio, sem.fin, tz]);

  useEffect(() => {
    cargar();
  }, [cargar]);

  const guardar = async () => {
    if (!actual) return null;
    setMsg('');
    const { data: per, error } = await supabase
      .from('periodos')
      .upsert({ empresa_id: actual.empresa_id, inicio: sem.inicio, fin: sem.fin, pago: sem.pago, estado: 'en_revision' }, { onConflict: 'empresa_id,inicio' })
      .select('id')
      .single();
    if (error) {
      setMsg(error.message);
      return null;
    }
    const filasBD = filas.filter((f) => f.r).map(({ t, r }) => ({
      periodo_id: per.id,
      trabajador_id: t.id,
      empresa_id: actual.empresa_id,
      horas_ordinarias: r!.horasOrdinarias,
      horas_extra_dobles: r!.horasExtraDobles,
      horas_extra_triples: r!.horasExtraTriples,
      retardos: r!.retardos,
      faltas: r!.faltas,
      horas_por_proyecto: r!.horasPorProyecto,
      alertas: r!.alertas,
      calculado_en: new Date().toISOString(),
    }));
    const { error: e2 } = await supabase.from('periodo_trabajador').upsert(filasBD, { onConflict: 'periodo_id,trabajador_id' });
    if (e2) {
      setMsg(e2.message);
      return null;
    }
    setMsg('Cálculo guardado.');
    return per.id as string;
  };

  const aprobar = async () => {
    if (!confirm(`¿Aprobar las horas de la semana ${sem.inicio} a ${sem.fin} para pago el ${sem.pago}?`)) return;
    const id = await guardar();
    if (!id) return;
    const { error } = await supabase.rpc('aprobar_periodo', { p_periodo: id });
    setMsg(error ? error.message : 'Semana aprobada por Dirección.');
    cargar();
  };

  const csvResumen = () =>
    descargarCsv(`horas_${sem.inicio}_${sem.fin}.csv`, [
      ['No.', 'Trabajador', 'Horas trabajadas', 'Ordinarias', 'Extra dobles', 'Extra triples', 'Retardos', 'Faltas', 'Faltas justificadas', 'Alertas'],
      ...filas.map(({ t, r }) => [t.numero, t.nombre, r?.horasTrabajadas, r?.horasOrdinarias, r?.horasExtraDobles, r?.horasExtraTriples, r?.retardos, r?.faltas, r?.faltasJustificadas, r?.alertas.map((a) => ALERTA[a.codigo]).join('; ')]),
    ]);

  // Registro electrónico de jornada (art. 132 fr. XXXIV LFT): todas las checadas de la semana con su evidencia.
  const csvRegistro = () => {
    const nombre = Object.fromEntries(filas.map(({ t }) => [t.id, t.nombre]));
    descargarCsv(`registro_jornada_${sem.inicio}_${sem.fin}.csv`, [
      ['Trabajador', 'Tipo', 'Fecha y hora', 'Recibido en servidor', 'Proyecto', 'Motivo cambio', 'Latitud', 'Longitud', 'Fuera de zona', 'Origen', 'Anulada'],
      ...checadas
        .filter((c) => {
          const f = new Date(c.ocurrido_en).toLocaleDateString('en-CA', { timeZone: tz });
          return f >= sem.inicio && f <= sem.fin;
        })
        .map((c) => [nombre[c.trabajador_id], c.tipo, fechaHoraLocal(c.ocurrido_en, tz), fechaHoraLocal(c.recibido_en, tz), c.proyecto_id ? proyectos[c.proyecto_id] : '', c.motivo_cambio, c.lat, c.lng, c.fuera_zona ? 'Sí' : 'No', c.origen, c.anulada ? 'Sí' : 'No']),
    ]);
  };

  const esDireccion = actual?.rol === 'direccion';
  const nombreProyecto = (id: string) => (id === SIN_PROYECTO ? 'Sin proyecto' : proyectos[id] ?? id);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold">Semana de nómina</h1>
        <button className="btn-sec" onClick={() => setRef(sumarDias(sem.inicio, -7))}>←</button>
        <span className="font-medium">Viernes {sem.inicio} a jueves {sem.fin} · pago {sem.pago}</span>
        <button className="btn-sec" onClick={() => setRef(sumarDias(sem.inicio, 7))}>→</button>
        <span className={`rounded px-2 py-1 text-xs uppercase ${periodo?.estado === 'aprobado' ? 'bg-green-100 text-green-800' : 'bg-stone-200 text-stone-700'}`}>{periodo?.estado ?? 'sin guardar'}</span>
      </div>

      <div className="flex flex-wrap gap-3">
        <button className="btn-sec" onClick={guardar} disabled={cargando}>Guardar cálculo</button>
        {esDireccion && <button className="btn" onClick={aprobar} disabled={cargando || periodo?.estado === 'aprobado'}>Aprobar semana para pago</button>}
        <button className="btn-sec" onClick={csvResumen}>Descargar resumen (Excel)</button>
        <button className="btn-sec" onClick={csvRegistro}>Descargar registro de jornada</button>
        {msg && <span className="self-center text-sm">{msg}</span>}
      </div>

      <div className="tarjeta overflow-x-auto">
        <table className="tabla">
          <thead>
            <tr><th>Trabajador</th><th>Trabajadas</th><th>Ordinarias</th><th>Extra ×2</th><th>Extra ×3</th><th>Retardos</th><th>Faltas</th><th>Avisos</th><th></th></tr>
          </thead>
          <tbody>
            {cargando && <tr><td colSpan={9} className="text-stone-500">Calculando…</td></tr>}
            {!cargando && filas.map(({ t, r, aprobado }) => (
              <Fragment key={t.id}>
                <tr>
                  <td className="font-medium">{t.nombre}{aprobado && <span className="ml-2 text-xs text-green-700">✓ aprobado</span>}</td>
                  {r ? (
                    <>
                      <td>{r.horasTrabajadas}</td>
                      <td>{r.horasOrdinarias}</td>
                      <td className={r.horasExtraDobles ? 'font-semibold' : ''}>{r.horasExtraDobles}</td>
                      <td className={r.horasExtraTriples ? 'font-semibold text-red-700' : ''}>{r.horasExtraTriples}</td>
                      <td>{r.retardos}</td>
                      <td>{r.faltas}{r.faltasJustificadas ? ` (+${r.faltasJustificadas} just.)` : ''}</td>
                      <td className="text-xs">{[...new Set(r.alertas.map((a) => ALERTA[a.codigo]))].join(', ')}</td>
                      <td><button className="text-sky-800 underline" onClick={() => setAbierto(abierto === t.id ? null : t.id)}>{abierto === t.id ? 'Ocultar' : 'Detalle'}</button></td>
                    </>
                  ) : (
                    <td colSpan={8} className="text-amber-700">Sin horario asignado: asígnalo en Trabajadores.</td>
                  )}
                </tr>
                {r && abierto === t.id && (
                  <tr>
                    <td colSpan={9} className="bg-stone-50">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <strong>Horas por proyecto</strong>
                          <ul className="mt-1">
                            {Object.entries(r.horasPorProyecto).map(([p, h]) => <li key={p}>{nombreProyecto(p)}: {h} h</li>)}
                          </ul>
                          <strong className="mt-3 block">Días</strong>
                          <ul className="mt-1">
                            {r.jornadas.map((j) => <li key={j.fecha}>{j.fecha}: {Math.round((j.minutosTrabajados / 60) * 100) / 100} h{j.cambios.length ? ` · ${j.cambios.length} cambio(s)` : ''}</li>)}
                          </ul>
                        </div>
                        <div>
                          <strong>Avisos</strong>
                          <ul className="mt-1 text-sm">
                            {r.alertas.length === 0 && <li>Ninguno.</li>}
                            {r.alertas.map((a, i) => <li key={i}>{a.fecha ? `${a.fecha}: ` : ''}{a.detalle}</li>)}
                          </ul>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-sm text-stone-500">Horas extra según el tope legal del año (46 h en 2027): al doble hasta 9 por semana, el excedente al triple. Si alguien no checó sus descansos, se descuentan los del horario.</p>
    </div>
  );
}
