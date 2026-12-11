-- Sistema de asistencias y nómina — esquema inicial (fase 1: checado)
-- Multiempresa: organizacion > empresas > sitios / trabajadores / proyectos.
-- Toda tabla de negocio lleva empresa_id y se protege con RLS.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------
create type rol_usuario as enum ('ayudante', 'operador', 'administrativo', 'administrador', 'direccion');
create type tipo_checada as enum ('entrada', 'salida', 'inicio_descanso', 'fin_descanso', 'cambio_proyecto');
create type origen_checada as enum ('app', 'asistido', 'correccion');
create type tipo_sitio as enum ('taller', 'tienda', 'obra', 'oficina');
create type estado_proyecto as enum ('cotizado', 'activo', 'pausado', 'terminado', 'cancelado');
create type estado_periodo as enum ('abierto', 'en_revision', 'aprobado', 'pagado');

-- ---------------------------------------------------------------
-- Organización y empresas
-- ---------------------------------------------------------------
create table organizaciones (
  id uuid primary key default gen_random_uuid(),
  nombre text not null,
  plan text not null default 'piloto',
  creado_en timestamptz not null default now()
);

create table empresas (
  id uuid primary key default gen_random_uuid(),
  organizacion_id uuid not null references organizaciones(id) on delete cascade,
  nombre text not null,
  razon_social text,
  rfc text,
  registro_patronal text,
  prima_riesgo numeric(7,5),             -- p. ej. 0.0754 (7.54%)
  zona_salarial text not null default 'frontera' check (zona_salarial in ('general', 'frontera')),
  zona_horaria text not null default 'America/Tijuana',
  dia_corte smallint not null default 4,  -- 0=domingo ... 4=jueves
  creado_en timestamptz not null default now()
);

-- Membresía de un usuario (auth.users) en una empresa, con su rol.
create table miembros (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  empresa_id uuid not null references empresas(id) on delete cascade,
  rol rol_usuario not null,
  checado_asistido boolean not null default false, -- encargado de tienda
  activo boolean not null default true,
  unique (user_id, empresa_id)
);

-- ---------------------------------------------------------------
-- Sitios, horarios, trabajadores
-- ---------------------------------------------------------------
create table sitios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nombre text not null,
  tipo tipo_sitio not null,
  direccion text,
  lat double precision,
  lng double precision,
  radio_m integer not null default 150,
  activo boolean not null default true
);

-- dias: {"1":{"entrada":"07:00","salida":"18:00"}, ...} con 0=domingo..6=sábado
-- descansos: [{"nombre":"desayuno","minutos":30},{"nombre":"comida","minutos":60}]
create table horarios (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nombre text not null,
  dias jsonb not null,
  descansos jsonb not null default '[]',
  descanso_cuenta_como_jornada boolean not null default false,
  tolerancia_min smallint not null default 10
);

create table trabajadores (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null, -- null si checa solo asistido
  numero text,
  nombre text not null,
  puesto text,
  rol rol_usuario not null default 'operador',
  horario_id uuid references horarios(id),
  sitio_base_id uuid references sitios(id),
  sueldo_semanal numeric(12,2),
  fecha_ingreso date,
  curp text,
  rfc text,
  nss text,
  pin_hash text,                       -- PIN de 4-6 dígitos para checado asistido
  dispositivo_id text,                 -- un celular autorizado por trabajador
  foto_referencia_path text,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (empresa_id, numero)
);

-- ---------------------------------------------------------------
-- Clientes y proyectos
-- ---------------------------------------------------------------
create table clientes (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  nombre text not null,
  telefono text,
  correo text
);

create table proyectos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  clave text,
  nombre text not null,
  cliente_id uuid references clientes(id),
  sitio_id uuid references sitios(id),
  material text,
  pies_cuadrados numeric(10,2),
  cotizado_mano_obra numeric(12,2),
  cotizado_insumos numeric(12,2),
  estado estado_proyecto not null default 'activo',
  creado_en timestamptz not null default now()
);

create table motivos_cambio (
  id smallserial primary key,
  clave text unique not null,
  nombre text not null
);
insert into motivos_cambio (clave, nombre) values
  ('termino', 'Terminó el proyecto o la tarea'),
  ('plan_produccion', 'Cambio de plan de producción'),
  ('atraso_obra', 'Atraso en obra'),
  ('espera_material', 'Espera de material'),
  ('otro', 'Otro');

-- ---------------------------------------------------------------
-- Checadas (registro electrónico de jornada). Inmutables.
-- El id lo genera el celular para que la sincronización sin señal sea idempotente.
-- ---------------------------------------------------------------
create table checadas (
  id uuid primary key,
  empresa_id uuid not null references empresas(id) on delete cascade,
  trabajador_id uuid not null references trabajadores(id) on delete restrict,
  tipo tipo_checada not null,
  ocurrido_en timestamptz not null,           -- hora del celular al checar
  recibido_en timestamptz not null default now(), -- hora del servidor al sincronizar
  proyecto_id uuid references proyectos(id),
  motivo_cambio text references motivos_cambio(clave),
  nota text,
  sitio_id uuid references sitios(id),
  lat double precision,
  lng double precision,
  precision_m real,
  distancia_m real,
  fuera_zona boolean not null default false,
  ubicacion_simulada boolean not null default false,
  foto_path text,
  dispositivo_id text,
  reloj_sospechoso boolean not null default false,
  origen origen_checada not null default 'app',
  registrado_por uuid references auth.users(id),
  reemplaza_id uuid references checadas(id),   -- para correcciones
  anulada boolean not null default false,
  anulada_motivo text,
  anulada_por uuid references auth.users(id),
  check (tipo <> 'cambio_proyecto' or proyecto_id is not null)
);
create index checadas_trabajador_fecha on checadas (trabajador_id, ocurrido_en);
create index checadas_empresa_fecha on checadas (empresa_id, ocurrido_en);

-- Bitácora de cualquier corrección (requisito de auditoría).
create table bitacora (
  id bigserial primary key,
  empresa_id uuid not null references empresas(id) on delete cascade,
  tabla text not null,
  registro_id uuid not null,
  accion text not null,
  antes jsonb,
  despues jsonb,
  motivo text,
  autor uuid references auth.users(id),
  creado_en timestamptz not null default now()
);

-- ---------------------------------------------------------------
-- Incidencias y periodos de nómina (la nómina completa llega en fase 2)
-- ---------------------------------------------------------------
create table incidencias (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  trabajador_id uuid not null references trabajadores(id) on delete cascade,
  fecha date not null,
  tipo text not null check (tipo in ('falta', 'permiso', 'vacaciones', 'incapacidad', 'festivo')),
  justificada boolean not null default false,
  con_goce boolean not null default false,
  comprobante_path text,
  nota text,
  creado_por uuid references auth.users(id),
  unique (trabajador_id, fecha, tipo)
);

create table periodos (
  id uuid primary key default gen_random_uuid(),
  empresa_id uuid not null references empresas(id) on delete cascade,
  inicio date not null,   -- viernes
  fin date not null,      -- jueves (corte)
  pago date not null,     -- viernes siguiente
  estado estado_periodo not null default 'abierto',
  aprobado_por uuid references auth.users(id),
  aprobado_en timestamptz,
  unique (empresa_id, inicio)
);

-- Resumen semanal por trabajador, calculado por el motor de horas y aprobado por Dirección.
create table periodo_trabajador (
  periodo_id uuid not null references periodos(id) on delete cascade,
  trabajador_id uuid not null references trabajadores(id) on delete cascade,
  empresa_id uuid not null references empresas(id) on delete cascade,
  horas_ordinarias numeric(6,2) not null default 0,
  horas_extra_dobles numeric(6,2) not null default 0,
  horas_extra_triples numeric(6,2) not null default 0,
  retardos smallint not null default 0,
  faltas smallint not null default 0,
  horas_por_proyecto jsonb not null default '{}',
  alertas jsonb not null default '[]',
  aprobado boolean not null default false,
  nota_direccion text,
  calculado_en timestamptz not null default now(),
  primary key (periodo_id, trabajador_id)
);

-- Tablas legales por año (tope semanal, horas extra, UMA, salario mínimo...).
create table parametros_legales (
  anio smallint primary key,
  tope_semanal_horas numeric(4,1) not null,
  extra_dobles_semana numeric(4,1) not null,
  extra_max_diarias numeric(4,1) not null default 4,
  extra_max_dias_semana smallint not null default 4,
  salario_minimo_general numeric(10,2),
  salario_minimo_frontera numeric(10,2),
  uma_diaria numeric(10,2)
);
insert into parametros_legales values
  (2026, 48, 9, 4, 4, 315.04, 440.87, 117.31),
  (2027, 46, 9, 4, 4, 348.12, 462.91, null),
  (2028, 44, 10, 4, 4, null, null, null),
  (2029, 42, 11, 4, 4, null, null, null),
  (2030, 40, 12, 4, 4, null, null, null);

-- ---------------------------------------------------------------
-- Funciones de apoyo para RLS
-- ---------------------------------------------------------------
create or replace function mis_empresas() returns setof uuid
language sql stable security definer set search_path = public, extensions as $$
  select empresa_id from miembros where user_id = auth.uid() and activo
$$;

create or replace function tengo_rol(p_empresa uuid, p_roles rol_usuario[]) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (
    select 1 from miembros
    where user_id = auth.uid() and empresa_id = p_empresa and activo and rol = any(p_roles)
  )
$$;

create or replace function es_staff(p_empresa uuid) returns boolean
language sql stable as $$
  select tengo_rol(p_empresa, array['administrativo','administrador','direccion']::rol_usuario[])
$$;

create or replace function es_admin(p_empresa uuid) returns boolean
language sql stable as $$
  select tengo_rol(p_empresa, array['administrador','direccion']::rol_usuario[])
$$;

create or replace function mi_trabajador(p_empresa uuid) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select id from trabajadores where user_id = auth.uid() and empresa_id = p_empresa and activo limit 1
$$;

-- Distancia en metros (haversine).
create or replace function distancia_m(lat1 double precision, lng1 double precision,
                                       lat2 double precision, lng2 double precision)
returns double precision language sql immutable as $$
  select 2 * 6371000 * asin(sqrt(
    power(sin(radians(lat2 - lat1) / 2), 2) +
    cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)
  ))
$$;

-- Al insertar una checada: sitio más cercano, geocerca y reloj del celular.
create or replace function checada_antes_insertar() returns trigger
language plpgsql security definer set search_path = public, extensions as $$
declare
  s record;
begin
  if new.lat is not null and new.lng is not null then
    select id, radio_m, distancia_m(new.lat, new.lng, lat, lng) as d
      into s
      from sitios
     where empresa_id = new.empresa_id and activo and lat is not null
     order by distancia_m(new.lat, new.lng, lat, lng)
     limit 1;
    if found then
      new.distancia_m := s.d;
      new.fuera_zona := s.d > s.radio_m + coalesce(new.precision_m, 0);
      if new.sitio_id is null and s.d <= s.radio_m + coalesce(new.precision_m, 0) then
        new.sitio_id := s.id;
      end if;
    else
      new.fuera_zona := true;
    end if;
  else
    new.fuera_zona := true;
  end if;
  -- Una checada "del futuro" o con más de 7 días de atraso es sospechosa.
  new.reloj_sospechoso := new.ocurrido_en > now() + interval '5 minutes'
                       or new.ocurrido_en < now() - interval '7 days';
  new.recibido_en := now();
  return new;
end $$;

create trigger checadas_bi before insert on checadas
for each row execute function checada_antes_insertar();

-- Anular una checada sin borrarla, dejando bitácora.
create or replace function anular_checada(p_id uuid, p_motivo text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  c checadas;
begin
  select * into c from checadas where id = p_id;
  if not found then raise exception 'Checada no encontrada'; end if;
  if not es_staff(c.empresa_id) then raise exception 'Sin permiso'; end if;
  if coalesce(trim(p_motivo), '') = '' then raise exception 'El motivo es obligatorio'; end if;
  update checadas set anulada = true, anulada_motivo = p_motivo, anulada_por = auth.uid() where id = p_id;
  insert into bitacora (empresa_id, tabla, registro_id, accion, antes, motivo, autor)
  values (c.empresa_id, 'checadas', p_id, 'anular', to_jsonb(c), p_motivo, auth.uid());
end $$;

-- Checado asistido: el encargado registra la checada de otro trabajador con su PIN.
create or replace function checar_asistido(
  p_id uuid, p_trabajador uuid, p_pin text, p_tipo tipo_checada, p_ocurrido_en timestamptz,
  p_proyecto uuid, p_motivo text, p_nota text, p_lat double precision, p_lng double precision,
  p_precision real, p_foto text, p_dispositivo text
) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  t trabajadores;
begin
  select * into t from trabajadores where id = p_trabajador and activo;
  if not found then raise exception 'Trabajador no encontrado'; end if;
  if not exists (select 1 from miembros where user_id = auth.uid() and empresa_id = t.empresa_id
                 and activo and (checado_asistido or rol in ('administrativo','administrador','direccion'))) then
    raise exception 'Sin permiso de checado asistido';
  end if;
  if t.pin_hash is null or t.pin_hash <> crypt(p_pin, t.pin_hash) then
    raise exception 'PIN incorrecto';
  end if;
  insert into checadas (id, empresa_id, trabajador_id, tipo, ocurrido_en, proyecto_id, motivo_cambio, nota,
                        lat, lng, precision_m, foto_path, dispositivo_id, origen, registrado_por)
  values (p_id, t.empresa_id, t.id, p_tipo, p_ocurrido_en, p_proyecto, p_motivo, p_nota,
          p_lat, p_lng, p_precision, p_foto, p_dispositivo, 'asistido', auth.uid())
  on conflict (id) do nothing;
end $$;

-- Asignar o cambiar PIN (solo administración).
create or replace function asignar_pin(p_trabajador uuid, p_pin text) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  e uuid;
begin
  select empresa_id into e from trabajadores where id = p_trabajador;
  if not es_admin(e) then raise exception 'Sin permiso'; end if;
  if p_pin !~ '^[0-9]{4,6}$' then raise exception 'El PIN debe tener de 4 a 6 dígitos'; end if;
  update trabajadores set pin_hash = crypt(p_pin, gen_salt('bf')) where id = p_trabajador;
end $$;

-- ---------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------
alter table organizaciones enable row level security;
alter table empresas enable row level security;
alter table miembros enable row level security;
alter table sitios enable row level security;
alter table horarios enable row level security;
alter table trabajadores enable row level security;
alter table clientes enable row level security;
alter table proyectos enable row level security;
alter table motivos_cambio enable row level security;
alter table checadas enable row level security;
alter table bitacora enable row level security;
alter table incidencias enable row level security;
alter table periodos enable row level security;
alter table periodo_trabajador enable row level security;
alter table parametros_legales enable row level security;

create policy org_select on organizaciones for select using (
  id in (select organizacion_id from empresas where id in (select mis_empresas())));

create policy emp_select on empresas for select using (id in (select mis_empresas()));
create policy emp_update on empresas for update using (es_admin(id));

create policy mie_select on miembros for select using (user_id = auth.uid() or es_admin(empresa_id));
create policy mie_write on miembros for all using (es_admin(empresa_id)) with check (es_admin(empresa_id));

-- Catálogos que todos los miembros leen y solo staff/admin escriben.
create policy sit_select on sitios for select using (empresa_id in (select mis_empresas()));
create policy sit_write on sitios for all using (es_admin(empresa_id)) with check (es_admin(empresa_id));
create policy hor_select on horarios for select using (empresa_id in (select mis_empresas()));
create policy hor_write on horarios for all using (es_admin(empresa_id)) with check (es_admin(empresa_id));
create policy cli_select on clientes for select using (empresa_id in (select mis_empresas()));
create policy cli_write on clientes for all using (es_staff(empresa_id)) with check (es_staff(empresa_id));
create policy pro_select on proyectos for select using (empresa_id in (select mis_empresas()));
create policy pro_write on proyectos for all using (es_staff(empresa_id)) with check (es_staff(empresa_id));
create policy mot_select on motivos_cambio for select using (auth.uid() is not null);
create policy par_select on parametros_legales for select using (auth.uid() is not null);

-- Trabajadores: cada quien se ve a sí mismo; staff ve a todos; encargado ve la lista para checado asistido.
create policy tra_select on trabajadores for select using (
  user_id = auth.uid() or es_staff(empresa_id)
  or exists (select 1 from miembros m where m.user_id = auth.uid() and m.empresa_id = trabajadores.empresa_id
             and m.activo and m.checado_asistido));
create policy tra_write on trabajadores for all using (es_admin(empresa_id)) with check (es_admin(empresa_id));

-- Checadas: el trabajador inserta y lee las suyas; staff lee todas. Nadie actualiza ni borra directo.
create policy che_insert on checadas for insert with check (
  origen = 'app' and trabajador_id = mi_trabajador(empresa_id));
create policy che_select on checadas for select using (
  trabajador_id = mi_trabajador(empresa_id) or es_staff(empresa_id));

create policy bit_select on bitacora for select using (es_admin(empresa_id));

create policy inc_select on incidencias for select using (
  trabajador_id = mi_trabajador(empresa_id) or es_staff(empresa_id));
create policy inc_write on incidencias for all using (es_staff(empresa_id)) with check (es_staff(empresa_id));

create policy per_select on periodos for select using (empresa_id in (select mis_empresas()));
create policy per_write on periodos for all using (es_staff(empresa_id)) with check (es_staff(empresa_id));

create policy pt_select on periodo_trabajador for select using (
  trabajador_id = mi_trabajador(empresa_id) or es_staff(empresa_id));
create policy pt_write on periodo_trabajador for insert with check (es_staff(empresa_id));
-- Solo Dirección aprueba.
create policy pt_update on periodo_trabajador for update using (
  es_staff(empresa_id)) with check (
  es_staff(empresa_id) and (not aprobado or tengo_rol(empresa_id, array['direccion']::rol_usuario[])));

-- Aprobación de la semana completa: solo Dirección.
create or replace function aprobar_periodo(p_periodo uuid) returns void
language plpgsql security definer set search_path = public, extensions as $$
declare
  e uuid;
begin
  select empresa_id into e from periodos where id = p_periodo;
  if not tengo_rol(e, array['direccion']::rol_usuario[]) then
    raise exception 'Solo Dirección puede aprobar';
  end if;
  update periodo_trabajador set aprobado = true where periodo_id = p_periodo;
  update periodos set estado = 'aprobado', aprobado_por = auth.uid(), aprobado_en = now() where id = p_periodo;
  insert into bitacora (empresa_id, tabla, registro_id, accion, autor)
  values (e, 'periodos', p_periodo, 'aprobar', auth.uid());
end $$;

-- ---------------------------------------------------------------
-- Almacenamiento de selfies: selfies/<empresa_id>/<trabajador_id>/<checada_id>.jpg
-- ---------------------------------------------------------------
insert into storage.buckets (id, name, public) values ('selfies', 'selfies', false)
on conflict (id) do nothing;

create policy selfies_insert on storage.objects for insert with check (
  bucket_id = 'selfies'
  and (storage.foldername(name))[1]::uuid in (select mis_empresas()));
create policy selfies_select on storage.objects for select using (
  bucket_id = 'selfies'
  and (es_staff((storage.foldername(name))[1]::uuid)
       or (storage.foldername(name))[2]::uuid = mi_trabajador((storage.foldername(name))[1]::uuid)));
