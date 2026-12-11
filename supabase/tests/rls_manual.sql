set role authenticated;
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
insert into checadas(id,empresa_id,trabajador_id,tipo,ocurrido_en,lat,lng) values (gen_random_uuid(),'20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','entrada',now(),32.5150,-117.0383);
insert into checadas(id,empresa_id,trabajador_id,tipo,ocurrido_en,lat,lng) values (gen_random_uuid(),'20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000001','salida',now(),32.60,-117.0);
select tipo, round(distancia_m) d, fuera_zona, sitio_id is not null as en_sitio from checadas order by tipo;
\echo 'worker inserting for Pedro (should fail):'
\set ON_ERROR_STOP 0
insert into checadas(id,empresa_id,trabajador_id,tipo,ocurrido_en) values (gen_random_uuid(),'20000000-0000-0000-0000-000000000001','30000000-0000-0000-0000-000000000002','entrada',now());
\echo 'worker sees trabajadores:'
select nombre from trabajadores;
\echo 'user c (other empresa, asistido) checks Pedro (should fail: empresa ajena):'
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select checar_asistido(gen_random_uuid(),'30000000-0000-0000-0000-000000000002','4321','entrada',now(),null,null,null,null,null,null,null,null);
\echo 'direccion: wrong pin then right pin'
set request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select checar_asistido(gen_random_uuid(),'30000000-0000-0000-0000-000000000002','0000','entrada',now(),null,null,null,null,null,null,null,null);
select checar_asistido(gen_random_uuid(),'30000000-0000-0000-0000-000000000002','4321','entrada',now(),null,null,null,null,null,null,null,null);
select t.nombre, c.tipo, c.origen from checadas c join trabajadores t on t.id=c.trabajador_id order by 1,2;
\echo 'direct update by direccion (should change 0 rows):'
update checadas set tipo='salida';
