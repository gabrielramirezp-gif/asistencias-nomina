// Motor de horas: convierte checadas en jornadas diarias y un resumen semanal
// (horas ordinarias, extra dobles/triples, retardos, faltas, horas por proyecto y alertas).
// No depende de la base de datos ni de la app: se usa igual en el servidor, el panel y las pruebas.

export type TipoChecada = 'entrada' | 'salida' | 'inicio_descanso' | 'fin_descanso' | 'cambio_proyecto';

export interface Checada {
  id: string;
  tipo: TipoChecada;
  ocurridoEn: string; // ISO 8601
  proyectoId?: string | null;
  motivoCambio?: string | null;
  anulada?: boolean;
  fueraZona?: boolean;
  relojSospechoso?: boolean;
}

export interface DiaHorario {
  entrada: string; // "07:00"
  salida: string; // "18:00"
}

export interface Horario {
  /** Clave 0=domingo ... 6=sábado. Día ausente = descanso. */
  dias: Partial<Record<'0' | '1' | '2' | '3' | '4' | '5' | '6', DiaHorario>>;
  descansos: { nombre: string; minutos: number }[];
  descansoCuentaComoJornada: boolean;
  toleranciaMin: number;
}

export interface ParametrosLegales {
  topeSemanalHoras: number;
  extraDoblesSemana: number;
  extraMaxDiarias: number;
  extraMaxDiasSemana: number;
}

export interface Incidencia {
  fecha: string; // YYYY-MM-DD
  tipo: 'falta' | 'permiso' | 'vacaciones' | 'incapacidad' | 'festivo';
  justificada: boolean;
}

export type CodigoAlerta =
  | 'sin_salida'
  | 'secuencia_invalida'
  | 'descanso_no_registrado'
  | 'fuera_zona'
  | 'reloj_sospechoso'
  | 'retardo'
  | 'falta'
  | 'jornada_mayor_12h'
  | 'extra_diaria_mayor_limite'
  | 'extra_en_demasiados_dias'
  | 'extra_triple'
  | 'excede_limite_legal_extra';

export interface Alerta {
  codigo: CodigoAlerta;
  fecha?: string;
  detalle: string;
}

export interface Tramo {
  inicio: string;
  fin: string;
  proyectoId: string | null;
}

export interface Jornada {
  fecha: string;
  tramos: Tramo[];
  minutosTrabajados: number;
  minutosDescansoRegistrado: number;
  minutosPorProyecto: Record<string, number>;
  cambios: { ocurridoEn: string; proyectoId: string | null; motivo: string | null }[];
  primeraEntrada: string | null;
  alertas: Alerta[];
}

export const SIN_PROYECTO = 'sin_proyecto';

// ---------------------------------------------------------------
// Utilidades de zona horaria
// ---------------------------------------------------------------
const formatos = new Map<string, Intl.DateTimeFormat>();
function formato(tz: string): Intl.DateTimeFormat {
  let f = formatos.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatos.set(tz, f);
  }
  return f;
}

export function partesLocales(iso: string, tz: string) {
  const p = Object.fromEntries(formato(tz).formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { fecha: `${p.year}-${p.month}-${p.day}`, minutos: Number(p.hour) * 60 + Number(p.minute) };
}

export function diaSemana(fecha: string): number {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function sumarDias(fecha: string, n: number): string {
  const [y, m, d] = fecha.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function aMinutos(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function minutosEntre(a: string, b: string): number {
  return Math.max(0, (Date.parse(b) - Date.parse(a)) / 60000);
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Minutos programados de un día según el horario (ya sin descansos, si no cuentan como jornada). */
export function minutosProgramadosDia(horario: Horario, fecha: string): number {
  const dia = horario.dias[String(diaSemana(fecha)) as keyof Horario['dias']];
  if (!dia) return 0;
  const bruto = aMinutos(dia.salida) - aMinutos(dia.entrada);
  const descansos = horario.descansoCuentaComoJornada ? 0 : horario.descansos.reduce((s, d) => s + d.minutos, 0);
  return Math.max(0, bruto - descansos);
}

// ---------------------------------------------------------------
// Jornadas diarias
// ---------------------------------------------------------------
export function construirJornadas(checadas: Checada[], tz: string, horario?: Horario): Jornada[] {
  const validas = checadas.filter((c) => !c.anulada).sort((a, b) => Date.parse(a.ocurridoEn) - Date.parse(b.ocurridoEn));

  const jornadas: Jornada[] = [];
  let actual: Jornada | null = null;
  let estado: 'fuera' | 'trabajando' | 'descanso' = 'fuera';
  let inicioTramo: string | null = null;
  let inicioDescanso: string | null = null;
  let proyecto: string | null = null;

  const cerrarTramo = (fin: string) => {
    if (actual && inicioTramo) {
      actual.tramos.push({ inicio: inicioTramo, fin, proyectoId: proyecto });
    }
    inicioTramo = null;
  };

  const cerrarJornada = () => {
    if (!actual) return;
    if (estado !== 'fuera') {
      actual.alertas.push({ codigo: 'sin_salida', fecha: actual.fecha, detalle: 'No checó salida; el último tramo no se cuenta.' });
    }
    jornadas.push(actual);
    actual = null;
    estado = 'fuera';
    inicioTramo = null;
    inicioDescanso = null;
  };

  for (const c of validas) {
    const { fecha } = partesLocales(c.ocurridoEn, tz);

    // Una jornada abierta de otro día se cierra (salida olvidada).
    if (actual && actual.fecha !== fecha && c.tipo === 'entrada') cerrarJornada();

    switch (c.tipo) {
      case 'entrada': {
        if (estado !== 'fuera' && actual) {
          actual.alertas.push({ codigo: 'secuencia_invalida', fecha, detalle: 'Entrada repetida sin salida previa.' });
          cerrarTramo(c.ocurridoEn);
        }
        if (!actual) {
          actual = {
            fecha,
            tramos: [],
            minutosTrabajados: 0,
            minutosDescansoRegistrado: 0,
            minutosPorProyecto: {},
            cambios: [],
            primeraEntrada: c.ocurridoEn,
            alertas: [],
          };
        }
        proyecto = c.proyectoId ?? null;
        inicioTramo = c.ocurridoEn;
        estado = 'trabajando';
        break;
      }
      case 'cambio_proyecto': {
        if (!actual || estado !== 'trabajando') {
          (actual as Jornada | null)?.alertas.push({ codigo: 'secuencia_invalida', fecha, detalle: 'Cambio de proyecto sin estar trabajando.' });
          break;
        }
        cerrarTramo(c.ocurridoEn);
        proyecto = c.proyectoId ?? null;
        actual.cambios.push({ ocurridoEn: c.ocurridoEn, proyectoId: proyecto, motivo: c.motivoCambio ?? null });
        inicioTramo = c.ocurridoEn;
        break;
      }
      case 'inicio_descanso': {
        if (!actual || estado !== 'trabajando') {
          (actual as Jornada | null)?.alertas.push({ codigo: 'secuencia_invalida', fecha, detalle: 'Inicio de descanso sin estar trabajando.' });
          break;
        }
        cerrarTramo(c.ocurridoEn);
        inicioDescanso = c.ocurridoEn;
        estado = 'descanso';
        break;
      }
      case 'fin_descanso': {
        if (!actual || estado !== 'descanso') {
          (actual as Jornada | null)?.alertas.push({ codigo: 'secuencia_invalida', fecha, detalle: 'Fin de descanso sin descanso abierto.' });
          break;
        }
        if (inicioDescanso) actual.minutosDescansoRegistrado += minutosEntre(inicioDescanso, c.ocurridoEn);
        inicioDescanso = null;
        inicioTramo = c.ocurridoEn;
        estado = 'trabajando';
        break;
      }
      case 'salida': {
        if (!actual || estado === 'fuera') {
          (actual as Jornada | null)?.alertas.push({ codigo: 'secuencia_invalida', fecha, detalle: 'Salida sin entrada.' });
          break;
        }
        if (estado === 'trabajando') cerrarTramo(c.ocurridoEn);
        if (estado === 'descanso' && inicioDescanso) {
          actual.minutosDescansoRegistrado += minutosEntre(inicioDescanso, c.ocurridoEn);
        }
        estado = 'fuera';
        jornadas.push(actual);
        actual = null;
        break;
      }
    }
    const ultima: Jornada | undefined = (actual as Jornada | null) ?? jornadas[jornadas.length - 1];
    if (c.fueraZona) {
      ultima?.alertas.push({ codigo: 'fuera_zona', fecha, detalle: `Checada de ${c.tipo} fuera de la geocerca.` });
    }
    if (c.relojSospechoso) {
      ultima?.alertas.push({ codigo: 'reloj_sospechoso', fecha, detalle: 'La hora del celular no coincide con la del servidor.' });
    }
  }
  cerrarJornada();

  // Totales por jornada (agrupando varias entradas del mismo día).
  const porFecha = new Map<string, Jornada>();
  for (const j of jornadas) {
    const prev = porFecha.get(j.fecha);
    if (prev) {
      prev.tramos.push(...j.tramos);
      prev.cambios.push(...j.cambios);
      prev.alertas.push(...j.alertas);
      prev.minutosDescansoRegistrado += j.minutosDescansoRegistrado;
    } else {
      porFecha.set(j.fecha, j);
    }
  }

  const descansoProgramado = horario && !horario.descansoCuentaComoJornada
    ? horario.descansos.reduce((s, d) => s + d.minutos, 0)
    : 0;

  for (const j of porFecha.values()) {
    for (const t of j.tramos) {
      const m = minutosEntre(t.inicio, t.fin);
      const clave = t.proyectoId ?? SIN_PROYECTO;
      j.minutosPorProyecto[clave] = (j.minutosPorProyecto[clave] ?? 0) + m;
      j.minutosTrabajados += m;
    }
    // Si no registró descansos, se descuenta el descanso del horario (y se avisa).
    const faltante = Math.max(0, descansoProgramado - j.minutosDescansoRegistrado);
    if (faltante > 0 && j.minutosTrabajados > 0) {
      const descontar = Math.min(faltante, j.minutosTrabajados);
      const factor = (j.minutosTrabajados - descontar) / j.minutosTrabajados;
      for (const k of Object.keys(j.minutosPorProyecto)) j.minutosPorProyecto[k] *= factor;
      j.minutosTrabajados -= descontar;
      j.alertas.push({
        codigo: 'descanso_no_registrado',
        fecha: j.fecha,
        detalle: `No registró ${Math.round(faltante)} min de descanso; se descontaron según el horario.`,
      });
    }
  }

  return [...porFecha.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
}

// ---------------------------------------------------------------
// Resumen semanal
// ---------------------------------------------------------------
export interface ResumenSemana {
  inicio: string;
  fin: string;
  jornadas: Jornada[];
  horasTrabajadas: number;
  horasProgramadas: number;
  horasOrdinarias: number;
  horasExtraDobles: number;
  horasExtraTriples: number;
  retardos: number;
  faltas: number;
  faltasJustificadas: number;
  horasPorProyecto: Record<string, number>;
  alertas: Alerta[];
}

export function resumenSemana(opts: {
  checadas: Checada[];
  horario: Horario;
  parametros: ParametrosLegales;
  tz: string;
  inicio: string; // viernes, YYYY-MM-DD
  fin: string; // jueves, YYYY-MM-DD
  incidencias?: Incidencia[];
}): ResumenSemana {
  const { horario, parametros, tz, inicio, fin } = opts;
  const incidencias = opts.incidencias ?? [];
  const jornadas = construirJornadas(opts.checadas, tz, horario).filter((j) => j.fecha >= inicio && j.fecha <= fin);

  const alertas: Alerta[] = jornadas.flatMap((j) => j.alertas);
  let retardos = 0;
  let faltas = 0;
  let faltasJustificadas = 0;
  let programadoMin = 0;
  let diasConExtra = 0;
  const horasPorProyecto: Record<string, number> = {};

  for (let f = inicio; f <= fin; f = sumarDias(f, 1)) {
    const prog = minutosProgramadosDia(horario, f);
    programadoMin += prog;
    const j = jornadas.find((x) => x.fecha === f);
    const inc = incidencias.find((x) => x.fecha === f);

    if (prog > 0 && (!j || j.minutosTrabajados === 0)) {
      if (inc && (inc.justificada || inc.tipo !== 'falta')) {
        faltasJustificadas++;
      } else if (!inc || inc.tipo === 'falta') {
        faltas++;
        alertas.push({ codigo: 'falta', fecha: f, detalle: 'Día programado sin checadas.' });
      }
    }
    if (!j) continue;

    // Retardo contra la entrada del horario + tolerancia.
    const diaHor = horario.dias[String(diaSemana(f)) as keyof Horario['dias']];
    if (diaHor && j.primeraEntrada) {
      const llego = partesLocales(j.primeraEntrada, tz).minutos;
      if (llego > aMinutos(diaHor.entrada) + horario.toleranciaMin) {
        retardos++;
        alertas.push({
          codigo: 'retardo',
          fecha: f,
          detalle: `Llegó ${llego - aMinutos(diaHor.entrada)} min tarde.`,
        });
      }
    }

    if (j.minutosTrabajados > 12 * 60) {
      alertas.push({ codigo: 'jornada_mayor_12h', fecha: f, detalle: 'Jornada más extra mayor a 12 h.' });
    }
    const extraDia = j.minutosTrabajados - prog;
    if (extraDia > 1) {
      diasConExtra++;
      if (extraDia > parametros.extraMaxDiarias * 60) {
        alertas.push({
          codigo: 'extra_diaria_mayor_limite',
          fecha: f,
          detalle: `${r2(extraDia / 60)} h extra en el día (máximo ${parametros.extraMaxDiarias}).`,
        });
      }
    }

    for (const [p, m] of Object.entries(j.minutosPorProyecto)) {
      horasPorProyecto[p] = r2((horasPorProyecto[p] ?? 0) + m / 60);
    }
  }

  if (diasConExtra > parametros.extraMaxDiasSemana) {
    alertas.push({
      codigo: 'extra_en_demasiados_dias',
      detalle: `Tiempo extra en ${diasConExtra} días (máximo ${parametros.extraMaxDiasSemana}).`,
    });
  }

  const trabajadoMin = jornadas.reduce((s, j) => s + j.minutosTrabajados, 0);
  const ordinariaMaxMin = Math.min(programadoMin, parametros.topeSemanalHoras * 60);
  const ordinariasMin = Math.min(trabajadoMin, ordinariaMaxMin);
  const extraMin = Math.max(0, trabajadoMin - ordinariaMaxMin);
  const doblesMin = Math.min(extraMin, parametros.extraDoblesSemana * 60);
  const triplesMin = extraMin - doblesMin;

  if (triplesMin > 0) {
    alertas.push({ codigo: 'extra_triple', detalle: `${r2(triplesMin / 60)} h extra se pagan al triple.` });
  }
  // La ley permite como máximo 4 h triples por semana sobre el tope de dobles.
  if (triplesMin > 4 * 60) {
    alertas.push({ codigo: 'excede_limite_legal_extra', detalle: 'Las horas extra rebasan el máximo legal de la semana.' });
  }

  return {
    inicio,
    fin,
    jornadas,
    horasTrabajadas: r2(trabajadoMin / 60),
    horasProgramadas: r2(programadoMin / 60),
    horasOrdinarias: r2(ordinariasMin / 60),
    horasExtraDobles: r2(doblesMin / 60),
    horasExtraTriples: r2(triplesMin / 60),
    retardos,
    faltas,
    faltasJustificadas,
    horasPorProyecto,
    alertas,
  };
}

/** Semana de nómina (viernes a jueves) que contiene la fecha dada, y el viernes de pago. */
export function semanaDeNomina(fecha: string, diaCorte = 4) {
  const dow = diaSemana(fecha);
  const diasDesdeInicio = (dow - ((diaCorte + 1) % 7) + 7) % 7;
  const inicio = sumarDias(fecha, -diasDesdeInicio);
  const fin = sumarDias(inicio, 6);
  return { inicio, fin, pago: sumarDias(fin, 1) };
}
