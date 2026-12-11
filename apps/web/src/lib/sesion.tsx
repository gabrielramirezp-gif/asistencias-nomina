'use client';
import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { supabase } from './supabase';

export type Rol = 'ayudante' | 'operador' | 'administrativo' | 'administrador' | 'direccion';

export interface Membresia {
  empresa_id: string;
  rol: Rol;
  empresa: { nombre: string; zona_horaria: string; dia_corte: number };
}

interface Ctx {
  sesion: Session | null | undefined;
  membresias: Membresia[];
  actual: Membresia | null;
  elegirEmpresa: (id: string) => void;
}

const Contexto = createContext<Ctx>({ sesion: undefined, membresias: [], actual: null, elegirEmpresa: () => {} });

export function ProveedorSesion({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined);
  const [membresias, setMembresias] = useState<Membresia[]>([]);
  const [empresaId, setEmpresaId] = useState<string | null>(null);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSesion(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSesion(s));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!sesion) {
      setMembresias([]);
      return;
    }
    supabase
      .from('miembros')
      .select('empresa_id, rol, empresa:empresas(nombre, zona_horaria, dia_corte)')
      .eq('user_id', sesion.user.id)
      .eq('activo', true)
      .then(({ data }) => {
        const m = (data ?? []) as unknown as Membresia[];
        setMembresias(m);
        const guardada = typeof window !== 'undefined' ? localStorage.getItem('empresa') : null;
        setEmpresaId(m.find((x) => x.empresa_id === guardada)?.empresa_id ?? m[0]?.empresa_id ?? null);
      });
  }, [sesion]);

  const elegirEmpresa = (id: string) => {
    localStorage.setItem('empresa', id);
    setEmpresaId(id);
  };

  return (
    <Contexto.Provider value={{ sesion, membresias, actual: membresias.find((m) => m.empresa_id === empresaId) ?? null, elegirEmpresa }}>
      {children}
    </Contexto.Provider>
  );
}

export const useSesion = () => useContext(Contexto);

export const esStaff = (r?: Rol) => r === 'administrativo' || r === 'administrador' || r === 'direccion';
export const esAdmin = (r?: Rol) => r === 'administrador' || r === 'direccion';
