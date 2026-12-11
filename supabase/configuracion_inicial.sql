-- Configuración inicial: se corre UNA vez en Supabase > SQL Editor, después de la migración.
-- Antes: crea tu usuario en Supabase > Authentication > Users > Add user (con tu correo y contraseña).
-- Cambia los valores marcados con  <-- CAMBIAR  y ejecuta.

do $$
declare
  v_correo text := 'tu-correo@ejemplo.com';           -- <-- CAMBIAR: el correo con el que creaste tu usuario
  v_org uuid;
  v_user uuid;
  v_emp uuid;
  v_nombre text;
  v_empresas text[] := array[                          -- <-- CAMBIAR: nombres de tus empresas
    'Cubiertas de Piedra',
    'Empresa 2',
    'Empresa 3',
    'Empresa 4'
  ];
begin
  select id into v_user from auth.users where email = lower(v_correo);
  if v_user is null then
    raise exception 'No existe el usuario %. Créalo primero en Authentication > Users.', v_correo;
  end if;

  insert into organizaciones (nombre) values ('Grupo Gabriel') returning id into v_org;  -- <-- CAMBIAR si quieres

  foreach v_nombre in array v_empresas loop
    insert into empresas (organizacion_id, nombre) values (v_org, v_nombre) returning id into v_emp;

    -- Tú como Dirección en cada empresa.
    insert into miembros (user_id, empresa_id, rol) values (v_user, v_emp, 'direccion');

    -- Horarios actuales.
    insert into horarios (empresa_id, nombre, dias, descansos, tolerancia_min) values
      (v_emp, 'Taller L-V 7:00 a 18:00',
       '{"1":{"entrada":"07:00","salida":"18:00"},"2":{"entrada":"07:00","salida":"18:00"},"3":{"entrada":"07:00","salida":"18:00"},"4":{"entrada":"07:00","salida":"18:00"},"5":{"entrada":"07:00","salida":"18:00"}}',
       '[{"nombre":"desayuno","minutos":30},{"nombre":"comida","minutos":60}]', 10),
      (v_emp, 'Ventas L-S 8:30 a 16:30',
       '{"1":{"entrada":"08:30","salida":"16:30"},"2":{"entrada":"08:30","salida":"16:30"},"3":{"entrada":"08:30","salida":"16:30"},"4":{"entrada":"08:30","salida":"16:30"},"5":{"entrada":"08:30","salida":"16:30"},"6":{"entrada":"08:30","salida":"16:30"}}',
       '[{"nombre":"comida","minutos":60}]', 10);
  end loop;

  raise notice 'Listo: % empresas creadas con dos horarios cada una.', array_length(v_empresas, 1);
end $$;
