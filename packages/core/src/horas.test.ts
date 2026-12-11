import { describe, expect, it } from 'vitest';
import { construirJornadas, resumenSemana, semanaDeNomina, type Checada, type Horario, type ParametrosLegales } from './horas';

const TZ = 'America/Tijuana';
const t = (fecha: string, hora: string) => `${fecha}T${hora}:00-08:00`; // enero: UTC-8
let n = 0;
const ch = (tipo: Checada['tipo'], fecha: string, hora: string, extra: Partial<Checada> = {}): Checada => ({
  id: String(++n),
  tipo,
  ocurridoEn: t(fecha, hora),
  ...extra,
});

const TALLER: Horario = {
  dias: {
    '1': { entrada: '07:00', salida: '18:00' },
    '2': { entrada: '07:00', salida: '18:00' },
    '3': { entrada: '07:00', salida: '18:00' },
    '4': { entrada: '07:00', salida: '18:00' },
    '5': { entrada: '07:00', salida: '18:00' },
  },
  descansos: [
    { nombre: 'desayuno', minutos: 30 },
    { nombre: 'comida', minutos: 60 },
  ],
  descansoCuentaComoJornada: false,
  toleranciaMin: 10,
};

const VENTAS: Horario = {
  dias: {
    '1': { entrada: '08:30', salida: '16:30' },
    '2': { entrada: '08:30', salida: '16:30' },
    '3': { entrada: '08:30', salida: '16:30' },
    '4': { entrada: '08:30', salida: '16:30' },
    '5': { entrada: '08:30', salida: '16:30' },
    '6': { entrada: '08:30', salida: '16:30' },
  },
  descansos: [{ nombre: 'comida', minutos: 60 }],
  descansoCuentaComoJornada: false,
  toleranciaMin: 10,
};

const P2027: ParametrosLegales = { topeSemanalHoras: 46, extraDoblesSemana: 9, extraMaxDiarias: 4, extraMaxDiasSemana: 4 };

// Semana de nómina: viernes 8 a jueves 14 de enero de 2027.
const SEMANA = { inicio: '2027-01-08', fin: '2027-01-14' };
const DIAS_TALLER = ['2027-01-08', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14'];

function diaCompletoTaller(fecha: string, proyecto = 'P1'): Checada[] {
  return [
    ch('entrada', fecha, '07:00', { proyectoId: proyecto }),
    ch('inicio_descanso', fecha, '09:00'),
    ch('fin_descanso', fecha, '09:30'),
    ch('inicio_descanso', fecha, '13:00'),
    ch('fin_descanso', fecha, '14:00'),
    ch('salida', fecha, '18:00'),
  ];
}

describe('semana de nómina', () => {
  it('va de viernes a jueves y se paga el viernes', () => {
    expect(semanaDeNomina('2027-01-12')).toEqual({ inicio: '2027-01-08', fin: '2027-01-14', pago: '2027-01-15' });
    expect(semanaDeNomina('2027-01-08')).toEqual({ inicio: '2027-01-08', fin: '2027-01-14', pago: '2027-01-15' });
    expect(semanaDeNomina('2027-01-14').inicio).toBe('2027-01-08');
    expect(semanaDeNomina('2027-01-15').inicio).toBe('2027-01-15');
  });
});

describe('taller 5 días, 7:00 a 18:00 con 1.5 h de descansos', () => {
  it('47.5 h en 2027: 46 ordinarias y 1.5 al doble', () => {
    const r = resumenSemana({
      checadas: DIAS_TALLER.flatMap((f) => diaCompletoTaller(f)),
      horario: TALLER,
      parametros: P2027,
      tz: TZ,
      ...SEMANA,
    });
    expect(r.horasTrabajadas).toBe(47.5);
    expect(r.horasProgramadas).toBe(47.5);
    expect(r.horasOrdinarias).toBe(46);
    expect(r.horasExtraDobles).toBe(1.5);
    expect(r.horasExtraTriples).toBe(0);
    expect(r.retardos).toBe(0);
    expect(r.faltas).toBe(0);
    expect(r.horasPorProyecto).toEqual({ P1: 47.5 });
  });

  it('con tope de 48 h (2026) no hay horas extra', () => {
    const r = resumenSemana({
      checadas: DIAS_TALLER.flatMap((f) => diaCompletoTaller(f)),
      horario: TALLER,
      parametros: { ...P2027, topeSemanalHoras: 48 },
      tz: TZ,
      ...SEMANA,
    });
    expect(r.horasOrdinarias).toBe(47.5);
    expect(r.horasExtraDobles).toBe(0);
  });

  it('se queda 2 h extra el lunes y martes: 5.5 h al doble', () => {
    const checadas = DIAS_TALLER.flatMap((f) => diaCompletoTaller(f)).map((c) =>
      c.tipo === 'salida' && (c.ocurridoEn.startsWith('2027-01-11') || c.ocurridoEn.startsWith('2027-01-12'))
        ? { ...c, ocurridoEn: c.ocurridoEn.replace('T18:00', 'T20:00') }
        : c,
    );
    const r = resumenSemana({ checadas, horario: TALLER, parametros: P2027, tz: TZ, ...SEMANA });
    expect(r.horasTrabajadas).toBe(51.5);
    expect(r.horasExtraDobles).toBe(5.5);
    expect(r.horasExtraTriples).toBe(0);
  });

  it('más de 9 h extra: el excedente va al triple', () => {
    const checadas = DIAS_TALLER.flatMap((f) => diaCompletoTaller(f)).map((c) =>
      c.tipo === 'salida' ? { ...c, ocurridoEn: c.ocurridoEn.replace('T18:00', 'T20:00') } : c,
    );
    const r = resumenSemana({ checadas, horario: TALLER, parametros: P2027, tz: TZ, ...SEMANA });
    expect(r.horasTrabajadas).toBe(57.5);
    expect(r.horasExtraDobles).toBe(9);
    expect(r.horasExtraTriples).toBe(2.5);
    expect(r.alertas.map((a) => a.codigo)).toContain('extra_triple');
    expect(r.alertas.map((a) => a.codigo)).toContain('extra_en_demasiados_dias');
  });
});

describe('ventas 6 días, 8:30 a 16:30 con 1 h de comida', () => {
  it('42 h: todo ordinario en 2027', () => {
    const dias = ['2027-01-08', '2027-01-09', '2027-01-11', '2027-01-12', '2027-01-13', '2027-01-14'];
    const checadas = dias.flatMap((f) => [
      ch('entrada', f, '08:30'),
      ch('inicio_descanso', f, '13:00'),
      ch('fin_descanso', f, '14:00'),
      ch('salida', f, '16:30'),
    ]);
    const r = resumenSemana({ checadas, horario: VENTAS, parametros: P2027, tz: TZ, ...SEMANA });
    expect(r.horasTrabajadas).toBe(42);
    expect(r.horasOrdinarias).toBe(42);
    expect(r.horasExtraDobles).toBe(0);
    expect(r.faltas).toBe(0);
  });
});

describe('proyectos y cambios', () => {
  it('reparte horas entre proyectos y guarda el motivo del cambio', () => {
    const f = '2027-01-11';
    const checadas = [
      ch('entrada', f, '07:00', { proyectoId: 'P1' }),
      ch('inicio_descanso', f, '09:00'),
      ch('fin_descanso', f, '09:30'),
      ch('cambio_proyecto', f, '11:00', { proyectoId: 'P2', motivoCambio: 'espera_material' }),
      ch('inicio_descanso', f, '13:00'),
      ch('fin_descanso', f, '14:00'),
      ch('salida', f, '18:00'),
    ];
    const [j] = construirJornadas(checadas, TZ, TALLER);
    expect(j.minutosTrabajados).toBe(570);
    expect(j.minutosPorProyecto).toEqual({ P1: 210, P2: 360 });
    expect(j.cambios).toEqual([{ ocurridoEn: t(f, '11:00'), proyectoId: 'P2', motivo: 'espera_material' }]);
    expect(j.alertas).toEqual([]);
  });

  it('si no checa descansos, descuenta los del horario y avisa', () => {
    const f = '2027-01-11';
    const checadas = [
      ch('entrada', f, '07:00', { proyectoId: 'P1' }),
      ch('cambio_proyecto', f, '12:30', { proyectoId: 'P2', motivoCambio: 'termino' }),
      ch('salida', f, '18:00'),
    ];
    const [j] = construirJornadas(checadas, TZ, TALLER);
    expect(j.minutosTrabajados).toBe(570);
    expect(j.minutosPorProyecto.P1).toBeCloseTo(285);
    expect(j.minutosPorProyecto.P2).toBeCloseTo(285);
    expect(j.alertas.map((a) => a.codigo)).toEqual(['descanso_no_registrado']);
  });
});

describe('incidencias', () => {
  it('retardo después de la tolerancia', () => {
    const checadas = DIAS_TALLER.flatMap((f) => diaCompletoTaller(f));
    checadas[0] = { ...checadas[0], ocurridoEn: t('2027-01-08', '07:15') };
    const r = resumenSemana({ checadas, horario: TALLER, parametros: P2027, tz: TZ, ...SEMANA });
    expect(r.retardos).toBe(1);
  });

  it('llegar dentro de la tolerancia no es retardo', () => {
    const checadas = DIAS_TALLER.flatMap((f) => diaCompletoTaller(f));
    checadas[0] = { ...checadas[0], ocurridoEn: t('2027-01-08', '07:10') };
    const r = resumenSemana({ checadas, horario: TALLER, parametros: P2027, tz: TZ, ...SEMANA });
    expect(r.retardos).toBe(0);
  });

  it('día sin checadas es falta, salvo que esté justificada', () => {
    const checadas = DIAS_TALLER.filter((f) => f !== '2027-01-11').flatMap((f) => diaCompletoTaller(f));
    const base = { checadas, horario: TALLER, parametros: P2027, tz: TZ, ...SEMANA };
    expect(resumenSemana(base).faltas).toBe(1);
    const just = resumenSemana({ ...base, incidencias: [{ fecha: '2027-01-11', tipo: 'falta', justificada: true }] });
    expect(just.faltas).toBe(0);
    expect(just.faltasJustificadas).toBe(1);
  });

  it('olvidar la salida genera alerta y no cuenta el tramo abierto', () => {
    const f = '2027-01-11';
    const checadas = [
      ch('entrada', f, '07:00'),
      ch('inicio_descanso', f, '09:00'),
      ch('fin_descanso', f, '09:30'),
      ch('entrada', '2027-01-12', '07:00'),
      ch('salida', '2027-01-12', '18:00'),
    ];
    const js = construirJornadas(checadas, TZ, TALLER);
    expect(js[0].alertas.map((a) => a.codigo)).toContain('sin_salida');
    expect(js[0].minutosTrabajados).toBe(60); // 7:00-9:00 = 2 h, menos 1 h de comida no registrada
  });

  it('ignora checadas anuladas y marca fuera de zona', () => {
    const f = '2027-01-11';
    const checadas = [
      ch('entrada', f, '07:00', { fueraZona: true }),
      ch('salida', f, '10:00', { anulada: true }),
      ch('salida', f, '12:00'),
    ];
    const [j] = construirJornadas(checadas, TZ);
    expect(j.minutosTrabajados).toBe(300);
    expect(j.alertas.map((a) => a.codigo)).toEqual(['fuera_zona']);
  });
});
