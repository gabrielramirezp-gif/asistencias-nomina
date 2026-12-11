import { useCallback, useEffect, useState } from 'react';
import { Alert, RefreshControl, ScrollView, Text, View } from 'react-native';
import { cargarMotivos, cargarProyectos, registrarChecada, type Motivo, type Perfil, type Proyecto } from '../datos';
import { contarPendientes, historialDesde, ultimoEvento, type EventoHistorial, type TipoChecada } from '../db';
import { sincronizar } from '../sync';
import { Boton, colores, horaCorta, NOMBRE_TIPO, s, Tarjeta } from '../ui';
import { ElegirProyecto } from './ElegirProyecto';
import { Selfie } from './Selfie';

type Estado = 'fuera' | 'trabajando' | 'descanso';

interface Paso {
  tipo: TipoChecada;
  proyectoId?: string | null;
  motivo?: string | null;
  nota?: string | null;
}

function estadoDesde(ultimo: EventoHistorial | null): Estado {
  if (!ultimo) return 'fuera';
  // Una jornada abierta de un día anterior se considera cerrada (salida olvidada).
  const mismoDia = new Date(ultimo.ocurrido_en).toDateString() === new Date().toDateString();
  if (!mismoDia) return 'fuera';
  if (ultimo.tipo === 'salida') return 'fuera';
  if (ultimo.tipo === 'inicio_descanso') return 'descanso';
  return 'trabajando';
}

export function Checador(props: { perfil: Perfil; onModoTienda?: () => void; onSalir: () => void }) {
  const { perfil } = props;
  const trabajadorId = perfil.trabajadorId!;
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [motivos, setMotivos] = useState<Motivo[]>([]);
  const [hoy, setHoy] = useState<EventoHistorial[]>([]);
  const [estado, setEstado] = useState<Estado>('fuera');
  const [proyectoActual, setProyectoActual] = useState<string | null>(null);
  const [pend, setPend] = useState(0);
  const [paso, setPaso] = useState<Paso | null>(null);
  const [elegir, setElegir] = useState<'entrada' | 'cambio' | null>(null);
  const [guardando, setGuardando] = useState(false);
  const [refrescando, setRefrescando] = useState(false);

  const recargarLocal = useCallback(() => {
    const inicioDia = new Date();
    inicioDia.setHours(0, 0, 0, 0);
    const eventos = historialDesde(trabajadorId, inicioDia.toISOString());
    setHoy(eventos);
    const ultimo = ultimoEvento(trabajadorId);
    setEstado(estadoDesde(ultimo));
    const conProyecto = [...eventos].reverse().find((e) => e.proyecto_id);
    setProyectoActual(conProyecto?.proyecto_id ?? null);
    setPend(contarPendientes());
  }, [trabajadorId]);

  const refrescar = useCallback(async () => {
    setRefrescando(true);
    const [p, m] = await Promise.all([cargarProyectos(perfil.empresaId), cargarMotivos()]);
    setProyectos(p);
    setMotivos(m);
    await sincronizar();
    recargarLocal();
    setRefrescando(false);
  }, [perfil.empresaId, recargarLocal]);

  useEffect(() => {
    recargarLocal();
    refrescar();
  }, [recargarLocal, refrescar]);

  const nombreProyecto = (id: string | null | undefined) => proyectos.find((p) => p.id === id)?.nombre ?? 'Proyecto';

  const alTomarFoto = async (uri: string | null) => {
    const p = paso;
    setPaso(null);
    if (!p || !uri) return;
    setGuardando(true);
    try {
      const r = await registrarChecada({
        modo: 'propia',
        empresaId: perfil.empresaId,
        trabajadorId,
        tipo: p.tipo,
        proyectoId: p.proyectoId ?? (p.tipo === 'fin_descanso' ? proyectoActual : null),
        motivo: p.motivo,
        nota: p.nota,
        fotoUri: uri,
      });
      recargarLocal();
      if (r.sinUbicacion) Alert.alert('Checada guardada sin ubicación', 'Activa la ubicación del celular para las siguientes.');
      sincronizar().then(recargarLocal);
    } catch (e) {
      Alert.alert('No se pudo guardar la checada', e instanceof Error ? e.message : String(e));
    } finally {
      setGuardando(false);
    }
  };

  return (
    <ScrollView style={s.pantalla} contentContainerStyle={[s.contenido, { paddingTop: 56 }]} refreshControl={<RefreshControl refreshing={refrescando} onRefresh={refrescar} />}>
      <Text style={s.titulo}>Hola, {perfil.trabajadorNombre?.split(' ')[0]}</Text>
      <Text style={s.subtitulo}>{perfil.empresaNombre}</Text>

      <Tarjeta>
        <Text style={s.etiqueta}>Estado</Text>
        <Text style={[s.grande, { color: estado === 'trabajando' ? colores.verde : estado === 'descanso' ? colores.ambar : colores.suave }]}>
          {estado === 'trabajando' ? 'Trabajando' : estado === 'descanso' ? 'En descanso' : 'Fuera de turno'}
        </Text>
        {estado !== 'fuera' && proyectoActual && <Text style={s.texto}>Proyecto: {nombreProyecto(proyectoActual)}</Text>}
      </Tarjeta>

      {estado === 'fuera' && <Boton titulo="Checar entrada" color={colores.verde} cargando={guardando} onPress={() => setElegir('entrada')} />}
      {estado === 'trabajando' && (
        <>
          <Boton titulo="Cambiar de proyecto" cargando={guardando} onPress={() => setElegir('cambio')} />
          <Boton titulo="Salir a desayuno o comida" color={colores.ambar} cargando={guardando} onPress={() => setPaso({ tipo: 'inicio_descanso' })} />
          <Boton titulo="Checar salida" color={colores.rojo} cargando={guardando} onPress={() => setPaso({ tipo: 'salida' })} />
        </>
      )}
      {estado === 'descanso' && <Boton titulo="Regresar de descanso" color={colores.verde} cargando={guardando} onPress={() => setPaso({ tipo: 'fin_descanso' })} />}

      <Tarjeta>
        <Text style={s.etiqueta}>Hoy</Text>
        {hoy.length === 0 && <Text style={s.subtitulo}>Sin checadas.</Text>}
        {hoy.map((e) => (
          <View key={e.id} style={[s.fila, { justifyContent: 'space-between' }]}>
            <Text style={s.texto}>
              {NOMBRE_TIPO[e.tipo]}
              {e.proyecto_id ? ` · ${nombreProyecto(e.proyecto_id)}` : ''}
            </Text>
            <Text style={s.texto}>{horaCorta(e.ocurrido_en)}</Text>
          </View>
        ))}
      </Tarjeta>

      <Text style={[s.subtitulo, { color: pend ? colores.ambar : colores.suave }]}>
        {pend ? `${pend} checada(s) por enviar. Se envían solas cuando haya señal.` : 'Todo enviado.'}
      </Text>

      {props.onModoTienda && <Boton titulo="Modo tienda (checar a otros)" secundario onPress={props.onModoTienda} />}
      <Boton titulo="Cerrar sesión" secundario color={colores.suave} onPress={props.onSalir} />

      <ElegirProyecto
        visible={elegir !== null}
        proyectos={proyectos}
        motivos={motivos}
        pedirMotivo={elegir === 'cambio'}
        excluir={elegir === 'cambio' ? proyectoActual : null}
        onListo={(r) => {
          const tipo = elegir === 'cambio' ? 'cambio_proyecto' : 'entrada';
          setElegir(null);
          if (r) setPaso({ tipo, proyectoId: r.proyectoId, motivo: r.motivo, nota: r.nota });
        }}
      />
      <Selfie visible={paso !== null} titulo={paso ? NOMBRE_TIPO[paso.tipo] : ''} onListo={alTomarFoto} />
    </ScrollView>
  );
}
