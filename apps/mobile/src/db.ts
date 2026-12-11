// Base local (SQLite) para checar sin señal: cola de envíos pendientes, historial propio y catálogos en caché.
import * as SQLite from 'expo-sqlite';

export type TipoChecada = 'entrada' | 'salida' | 'inicio_descanso' | 'fin_descanso' | 'cambio_proyecto';

export interface ChecadaLocal {
  id: string;
  empresa_id: string;
  trabajador_id: string;
  tipo: TipoChecada;
  ocurrido_en: string;
  proyecto_id: string | null;
  motivo_cambio: string | null;
  nota: string | null;
  lat: number | null;
  lng: number | null;
  precision_m: number | null;
  ubicacion_simulada: boolean;
  dispositivo_id: string;
}

export interface Pendiente {
  id: string;
  modo: 'propia' | 'asistida';
  payload: ChecadaLocal & { pin?: string };
  foto_uri: string | null;
  intentos: number;
  error: string | null;
}

const db = SQLite.openDatabaseSync('checador.db');

db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS pendientes (
    id TEXT PRIMARY KEY NOT NULL,
    modo TEXT NOT NULL,
    payload TEXT NOT NULL,
    foto_uri TEXT,
    intentos INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    creado_en INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS historial (
    id TEXT PRIMARY KEY NOT NULL,
    trabajador_id TEXT NOT NULL,
    tipo TEXT NOT NULL,
    ocurrido_en TEXT NOT NULL,
    proyecto_id TEXT
  );
  CREATE TABLE IF NOT EXISTS cache (
    clave TEXT PRIMARY KEY NOT NULL,
    valor TEXT NOT NULL
  );
`);

export function encolar(p: Omit<Pendiente, 'intentos' | 'error'>) {
  db.runSync(
    'INSERT OR IGNORE INTO pendientes (id, modo, payload, foto_uri, creado_en) VALUES (?, ?, ?, ?, ?)',
    p.id, p.modo, JSON.stringify(p.payload), p.foto_uri, Date.now(),
  );
  if (p.modo === 'propia') {
    db.runSync(
      'INSERT OR IGNORE INTO historial (id, trabajador_id, tipo, ocurrido_en, proyecto_id) VALUES (?, ?, ?, ?, ?)',
      p.id, p.payload.trabajador_id, p.payload.tipo, p.payload.ocurrido_en, p.payload.proyecto_id,
    );
  }
}

export function pendientes(): Pendiente[] {
  const rows = db.getAllSync<{ id: string; modo: string; payload: string; foto_uri: string | null; intentos: number; error: string | null }>(
    'SELECT id, modo, payload, foto_uri, intentos, error FROM pendientes ORDER BY creado_en',
  );
  return rows.map((r) => ({ ...r, modo: r.modo as Pendiente['modo'], payload: JSON.parse(r.payload) }));
}

export function contarPendientes(): number {
  return db.getFirstSync<{ n: number }>('SELECT COUNT(*) AS n FROM pendientes')?.n ?? 0;
}

export function quitarPendiente(id: string) {
  db.runSync('DELETE FROM pendientes WHERE id = ?', id);
}

export function marcarError(id: string, error: string) {
  db.runSync('UPDATE pendientes SET intentos = intentos + 1, error = ? WHERE id = ?', error, id);
}

export interface EventoHistorial {
  id: string;
  tipo: TipoChecada;
  ocurrido_en: string;
  proyecto_id: string | null;
}

export function historialDesde(trabajadorId: string, desdeIso: string): EventoHistorial[] {
  return db.getAllSync<EventoHistorial>(
    'SELECT id, tipo, ocurrido_en, proyecto_id FROM historial WHERE trabajador_id = ? AND ocurrido_en >= ? ORDER BY ocurrido_en',
    trabajadorId, desdeIso,
  );
}

export function ultimoEvento(trabajadorId: string): EventoHistorial | null {
  return db.getFirstSync<EventoHistorial>(
    'SELECT id, tipo, ocurrido_en, proyecto_id FROM historial WHERE trabajador_id = ? ORDER BY ocurrido_en DESC LIMIT 1',
    trabajadorId,
  );
}

export function guardarCache<T>(clave: string, valor: T) {
  db.runSync('INSERT OR REPLACE INTO cache (clave, valor) VALUES (?, ?)', clave, JSON.stringify(valor));
}

export function leerCache<T>(clave: string): T | null {
  const r = db.getFirstSync<{ valor: string }>('SELECT valor FROM cache WHERE clave = ?', clave);
  return r ? (JSON.parse(r.valor) as T) : null;
}

export function borrarTodo() {
  db.execSync('DELETE FROM cache; DELETE FROM historial;');
}
