// Sube las checadas guardadas en el celular cuando hay internet. Es seguro repetirla:
// el id de cada checada se genera en el celular y el servidor ignora duplicados.
import { File } from 'expo-file-system';
import * as Network from 'expo-network';
import { marcarError, pendientes, quitarPendiente } from './db';
import { supabase } from './supabase';

let enCurso = false;

export interface ResultadoSync {
  enviadas: number;
  conError: number;
  sinRed: boolean;
}

export async function sincronizar(): Promise<ResultadoSync> {
  if (enCurso) return { enviadas: 0, conError: 0, sinRed: false };
  enCurso = true;
  let enviadas = 0;
  let conError = 0;
  try {
    const red = await Network.getNetworkStateAsync();
    if (!red.isConnected || red.isInternetReachable === false) return { enviadas, conError, sinRed: true };

    for (const p of pendientes()) {
      const { pin, ...c } = p.payload;
      try {
        let fotoPath: string | null = null;
        if (p.foto_uri) {
          const archivo = new File(p.foto_uri);
          if (archivo.info().exists) {
            fotoPath = `${c.empresa_id}/${c.trabajador_id}/${c.id}.jpg`;
            const bytes = await archivo.bytes();
            const { error } = await supabase.storage
              .from('selfies')
              .upload(fotoPath, bytes, { contentType: 'image/jpeg', upsert: true });
            if (error) throw error;
          }
        }

        if (p.modo === 'propia') {
          const { error } = await supabase
            .from('checadas')
            .upsert({ ...c, foto_path: fotoPath, origen: 'app' }, { onConflict: 'id', ignoreDuplicates: true });
          if (error) throw error;
        } else {
          const { error } = await supabase.rpc('checar_asistido', {
            p_id: c.id,
            p_trabajador: c.trabajador_id,
            p_pin: pin ?? '',
            p_tipo: c.tipo,
            p_ocurrido_en: c.ocurrido_en,
            p_proyecto: c.proyecto_id,
            p_motivo: c.motivo_cambio,
            p_nota: c.nota,
            p_lat: c.lat,
            p_lng: c.lng,
            p_precision: c.precision_m,
            p_foto: fotoPath,
            p_dispositivo: c.dispositivo_id,
          });
          if (error) throw error;
        }

        quitarPendiente(p.id);
        if (p.foto_uri) {
          try {
            new File(p.foto_uri).delete();
          } catch {
            /* sin importancia */
          }
        }
        enviadas++;
      } catch (e) {
        conError++;
        marcarError(p.id, e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e));
      }
    }
  } finally {
    enCurso = false;
  }
  return { enviadas, conError, sinRed: false };
}
