// Alta de trabajador con usuario para la app. Usa la llave de servicio solo en el servidor
// y solo después de comprobar que quien llama es administrador o dirección de esa empresa.
import { createClient } from '@supabase/supabase-js';

const URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const SERVICIO = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const DOMINIO = 'asistencias.app';

interface Alta {
  empresaId: string;
  nombre: string;
  numero?: string;
  puesto?: string;
  rol: 'ayudante' | 'operador' | 'administrativo' | 'administrador' | 'direccion';
  horarioId?: string;
  sueldoSemanal?: number;
  usuario?: string;
  contrasena?: string;
  pin?: string;
  checadoAsistido?: boolean;
}

export async function POST(request: Request) {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  if (!token) return Response.json({ error: 'Sin sesión' }, { status: 401 });
  if (!SERVICIO) return Response.json({ error: 'Falta SUPABASE_SERVICE_ROLE_KEY en el servidor' }, { status: 500 });

  const comoUsuario = createClient(URL, ANON, { global: { headers: { Authorization: `Bearer ${token}` } } });
  const servicio = createClient(URL, SERVICIO, { auth: { persistSession: false } });

  const { data: quien } = await comoUsuario.auth.getUser(token);
  if (!quien.user) return Response.json({ error: 'Sesión inválida' }, { status: 401 });

  const b = (await request.json()) as Alta;
  const { data: m } = await servicio
    .from('miembros')
    .select('rol')
    .eq('user_id', quien.user.id)
    .eq('empresa_id', b.empresaId)
    .eq('activo', true)
    .maybeSingle();
  if (!m || !['administrador', 'direccion'].includes(m.rol)) {
    return Response.json({ error: 'Solo administrador o dirección pueden dar de alta' }, { status: 403 });
  }
  if (!b.nombre?.trim()) return Response.json({ error: 'El nombre es obligatorio' }, { status: 400 });

  let userId: string | null = null;
  if (b.usuario?.trim()) {
    if (!b.contrasena || b.contrasena.length < 8) {
      return Response.json({ error: 'La contraseña debe tener al menos 8 caracteres' }, { status: 400 });
    }
    const correo = b.usuario.includes('@') ? b.usuario.trim().toLowerCase() : `${b.usuario.trim().toLowerCase()}@${DOMINIO}`;
    const { data: u, error } = await servicio.auth.admin.createUser({ email: correo, password: b.contrasena, email_confirm: true });
    if (error) return Response.json({ error: error.message.includes('already') ? 'Ese usuario ya existe' : error.message }, { status: 400 });
    userId = u.user.id;
    const { error: e2 } = await servicio
      .from('miembros')
      .insert({ user_id: userId, empresa_id: b.empresaId, rol: b.rol, checado_asistido: !!b.checadoAsistido });
    if (e2) return Response.json({ error: e2.message }, { status: 400 });
  }

  const { data: t, error: e3 } = await servicio
    .from('trabajadores')
    .insert({
      empresa_id: b.empresaId,
      user_id: userId,
      nombre: b.nombre.trim(),
      numero: b.numero?.trim() || null,
      puesto: b.puesto?.trim() || null,
      rol: b.rol,
      horario_id: b.horarioId || null,
      sueldo_semanal: b.sueldoSemanal ?? null,
    })
    .select('id')
    .single();
  if (e3) return Response.json({ error: e3.message }, { status: 400 });

  if (b.pin) {
    const { error: e4 } = await comoUsuario.rpc('asignar_pin', { p_trabajador: t.id, p_pin: b.pin });
    if (e4) return Response.json({ error: `Trabajador creado, pero el PIN no: ${e4.message}` }, { status: 400 });
  }
  return Response.json({ id: t.id });
}
