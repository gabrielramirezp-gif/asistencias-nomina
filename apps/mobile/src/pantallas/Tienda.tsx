// Modo tienda (checado asistido): el encargado elige al trabajador, el trabajador pone su PIN y se toma su foto.
// El PIN se valida en el servidor al sincronizar; si es incorrecto la checada queda marcada con error.
import { useEffect, useMemo, useState } from 'react';
import { Alert, FlatList, Pressable, Text, TextInput, View } from 'react-native';
import { cargarMotivos, cargarProyectos, cargarTrabajadores, registrarChecada, type Motivo, type Perfil, type Proyecto, type TrabajadorLista } from '../datos';
import { contarPendientes, pendientes, type TipoChecada } from '../db';
import { sincronizar } from '../sync';
import { Boton, colores, NOMBRE_TIPO, s, Tarjeta } from '../ui';
import { ElegirProyecto } from './ElegirProyecto';
import { Selfie } from './Selfie';

const TIPOS: TipoChecada[] = ['entrada', 'inicio_descanso', 'fin_descanso', 'cambio_proyecto', 'salida'];

export function Tienda(props: { perfil: Perfil; onVolver: () => void }) {
  const [trabajadores, setTrabajadores] = useState<TrabajadorLista[]>([]);
  const [proyectos, setProyectos] = useState<Proyecto[]>([]);
  const [motivos, setMotivos] = useState<Motivo[]>([]);
  const [busca, setBusca] = useState('');
  const [trabajador, setTrabajador] = useState<TrabajadorLista | null>(null);
  const [tipo, setTipo] = useState<TipoChecada | null>(null);
  const [pin, setPin] = useState('');
  const [proy, setProy] = useState<{ proyectoId: string; motivo: string | null; nota: string | null } | null>(null);
  const [elegir, setElegir] = useState(false);
  const [foto, setFoto] = useState(false);
  const [pend, setPend] = useState(0);

  useEffect(() => {
    cargarTrabajadores(props.perfil.empresaId).then(setTrabajadores);
    cargarProyectos(props.perfil.empresaId).then(setProyectos);
    cargarMotivos().then(setMotivos);
    sincronizar().then(() => setPend(contarPendientes()));
  }, [props.perfil.empresaId]);

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return trabajadores.filter((t) => !q || t.nombre.toLowerCase().includes(q) || (t.numero ?? '').includes(q));
  }, [busca, trabajadores]);

  const reiniciar = () => {
    setTrabajador(null);
    setTipo(null);
    setPin('');
    setProy(null);
    setBusca('');
  };

  const necesitaProyecto = tipo === 'entrada' || tipo === 'cambio_proyecto';
  const listo = trabajador && tipo && pin.length >= 4 && (!necesitaProyecto || proy);

  const alTomarFoto = async (uri: string | null) => {
    setFoto(false);
    if (!uri || !trabajador || !tipo) return;
    try {
      await registrarChecada({
        modo: 'asistida',
        empresaId: props.perfil.empresaId,
        trabajadorId: trabajador.id,
        tipo,
        proyectoId: proy?.proyectoId,
        motivo: proy?.motivo,
        nota: proy?.nota,
        fotoUri: uri,
        pin,
      });
      Alert.alert('Checada guardada', `${NOMBRE_TIPO[tipo]} de ${trabajador.nombre}`);
      reiniciar();
      await sincronizar();
      setPend(contarPendientes());
      const errores = pendientes().filter((p) => p.error);
      if (errores.length) Alert.alert('Hay checadas con error', errores.map((e) => e.error).join('\n'));
    } catch (e) {
      Alert.alert('No se pudo guardar', e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <View style={[s.pantalla, s.contenido, { paddingTop: 56, flex: 1 }]}>
      <Text style={s.titulo}>Modo tienda</Text>
      {!trabajador ? (
        <>
          <TextInput style={s.input} placeholder="Buscar trabajador" value={busca} onChangeText={setBusca} />
          <FlatList
            data={lista}
            keyExtractor={(t) => t.id}
            renderItem={({ item }) => (
              <Pressable onPress={() => setTrabajador(item)} style={[s.tarjeta, { marginBottom: 8 }]}>
                <Text style={s.grande}>{item.nombre}</Text>
                {item.numero ? <Text style={s.subtitulo}>No. {item.numero}</Text> : null}
              </Pressable>
            )}
          />
        </>
      ) : (
        <>
          <Tarjeta>
            <Text style={s.grande}>{trabajador.nombre}</Text>
          </Tarjeta>
          <View style={[s.fila, { flexWrap: 'wrap' }]}>
            {TIPOS.map((t) => (
              <Pressable key={t} onPress={() => { setTipo(t); setProy(null); if (t === 'entrada' || t === 'cambio_proyecto') setElegir(true); }} style={[s.chip, tipo === t && s.chipActivo]}>
                <Text style={{ color: tipo === t ? '#fff' : colores.texto }}>{NOMBRE_TIPO[t]}</Text>
              </Pressable>
            ))}
          </View>
          {proy && <Text style={s.texto}>Proyecto: {proyectos.find((p) => p.id === proy.proyectoId)?.nombre}</Text>}
          <TextInput style={s.input} placeholder="PIN del trabajador" keyboardType="number-pad" secureTextEntry maxLength={6} value={pin} onChangeText={setPin} />
          <Boton titulo="Tomar foto y checar" color={colores.verde} deshabilitado={!listo} onPress={() => setFoto(true)} />
          <Boton titulo="Cancelar" secundario onPress={reiniciar} />
        </>
      )}
      <Text style={s.subtitulo}>{pend ? `${pend} checada(s) por enviar.` : 'Todo enviado.'}</Text>
      <Boton titulo="Volver a mi checador" secundario color={colores.suave} onPress={props.onVolver} />

      <ElegirProyecto
        visible={elegir}
        proyectos={proyectos}
        motivos={motivos}
        pedirMotivo={tipo === 'cambio_proyecto'}
        onListo={(r) => {
          setElegir(false);
          if (r) setProy(r);
          else setTipo(null);
        }}
      />
      <Selfie visible={foto} titulo={trabajador ? `${trabajador.nombre}: ${tipo ? NOMBRE_TIPO[tipo] : ''}` : ''} onListo={alTomarFoto} />
    </View>
  );
}
