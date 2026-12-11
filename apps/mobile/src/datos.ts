// Catálogos y perfil: se descargan cuando hay señal y se guardan para usarlos sin internet.
import * as Application from 'expo-application';
import * as Crypto from 'expo-crypto';
import { File, Paths } from 'expo-file-system';
import * as Location from 'expo-location';
import { Platform } from 'react-native';
import { encolar, guardarCache, leerCache, type ChecadaLocal, type TipoChecada } from './db';
import { supabase } from './supabase';

export interface Perfil {
  userId: string;
  empresaId: string;
  empresaNombre: string;
  rol: string;
  checadoAsistido: boolean;
  trabajadorId: string | null;
  trabajadorNombre: string | null;
}

export interface Proyecto {
  id: string;
  clave: string | null;
  nombre: string;
}

export interface Motivo {
  clave: string;
  nombre: string;
}

export interface TrabajadorLista {
  id: string;
  nombre: string;
  numero: string | null;
}

export async function cargarPerfil(): Promise<Perfil | null> {
  const { data: u } = await supabase.auth.getUser();
  if (!u.user) return leerCache<Perfil>('perfil');
  try {
    const { data: m, error } = await supabase
      .from('miembros')
      .select('empresa_id, rol, checado_asistido, empresas(nombre)')
      .eq('user_id', u.user.id)
      .eq('activo', true)
      .limit(1)
      .single();
    if (error) throw error;
    const { data: t } = await supabase
      .from('trabajadores')
      .select('id, nombre')
      .eq('user_id', u.user.id)
      .eq('empresa_id', m.empresa_id)
      .maybeSingle();
    const empresa = m.empresas as unknown as { nombre: string } | null;
    const perfil: Perfil = {
      userId: u.user.id,
      empresaId: m.empresa_id,
      empresaNombre: empresa?.nombre ?? '',
      rol: m.rol,
      checadoAsistido: m.checado_asistido,
      trabajadorId: t?.id ?? null,
      trabajadorNombre: t?.nombre ?? null,
    };
    guardarCache('perfil', perfil);
    return perfil;
  } catch {
    return leerCache<Perfil>('perfil');
  }
}

export async function cargarProyectos(empresaId: string): Promise<Proyecto[]> {
  try {
    const { data, error } = await supabase
      .from('proyectos')
      .select('id, clave, nombre')
      .eq('empresa_id', empresaId)
      .eq('estado', 'activo')
      .order('nombre');
    if (error) throw error;
    guardarCache('proyectos', data);
    return data;
  } catch {
    return leerCache<Proyecto[]>('proyectos') ?? [];
  }
}

export async function cargarMotivos(): Promise<Motivo[]> {
  try {
    const { data, error } = await supabase.from('motivos_cambio').select('clave, nombre').order('id');
    if (error) throw error;
    guardarCache('motivos', data);
    return data;
  } catch {
    return (
      leerCache<Motivo[]>('motivos') ?? [
        { clave: 'termino', nombre: 'Terminó el proyecto o la tarea' },
        { clave: 'plan_produccion', nombre: 'Cambio de plan de producción' },
        { clave: 'atraso_obra', nombre: 'Atraso en obra' },
        { clave: 'espera_material', nombre: 'Espera de material' },
        { clave: 'otro', nombre: 'Otro' },
      ]
    );
  }
}

export async function cargarTrabajadores(empresaId: string): Promise<TrabajadorLista[]> {
  try {
    const { data, error } = await supabase
      .from('trabajadores')
      .select('id, nombre, numero')
      .eq('empresa_id', empresaId)
      .eq('activo', true)
      .order('nombre');
    if (error) throw error;
    guardarCache('trabajadores', data);
    return data;
  } catch {
    return leerCache<TrabajadorLista[]>('trabajadores') ?? [];
  }
}

export function idDispositivo(): string {
  let id = leerCache<string>('dispositivo');
  if (!id) {
    id = Platform.OS === 'android' ? `android-${Application.getAndroidId()}` : `ios-${Crypto.randomUUID()}`;
    guardarCache('dispositivo', id);
  }
  return id;
}

export async function ubicacionActual() {
  const { status } = await Location.requestForegroundPermissionsAsync();
  if (status !== 'granted') return null;
  try {
    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
    return pos;
  } catch {
    return await Location.getLastKnownPositionAsync();
  }
}

/** Guarda la checada en el celular (con foto) y la deja en cola para sincronizar. */
export async function registrarChecada(opts: {
  modo: 'propia' | 'asistida';
  empresaId: string;
  trabajadorId: string;
  tipo: TipoChecada;
  proyectoId?: string | null;
  motivo?: string | null;
  nota?: string | null;
  fotoUri: string | null;
  pin?: string;
}) {
  const id = Crypto.randomUUID();
  const ocurrido = new Date().toISOString();
  const pos = await ubicacionActual();

  // Copiamos la foto a una carpeta permanente: la caché puede borrarse antes de sincronizar.
  let fotoUri: string | null = null;
  if (opts.fotoUri) {
    const destino = new File(Paths.document, `selfie-${id}.jpg`);
    await new File(opts.fotoUri).copy(destino);
    fotoUri = destino.uri;
  }

  const payload: ChecadaLocal & { pin?: string } = {
    id,
    empresa_id: opts.empresaId,
    trabajador_id: opts.trabajadorId,
    tipo: opts.tipo,
    ocurrido_en: ocurrido,
    proyecto_id: opts.proyectoId ?? null,
    motivo_cambio: opts.motivo ?? null,
    nota: opts.nota ?? null,
    lat: pos?.coords.latitude ?? null,
    lng: pos?.coords.longitude ?? null,
    precision_m: pos?.coords.accuracy ?? null,
    ubicacion_simulada: pos?.mocked ?? false,
    dispositivo_id: idDispositivo(),
    pin: opts.pin,
  };
  encolar({ id, modo: opts.modo, payload, foto_uri: fotoUri });
  return { id, sinUbicacion: !pos };
}
