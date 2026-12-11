import { useMemo, useState } from 'react';
import { FlatList, Modal, Pressable, Text, TextInput, View } from 'react-native';
import type { Motivo, Proyecto } from '../datos';
import { Boton, colores, s } from '../ui';

/** Lista de proyectos con buscador. Si pedirMotivo, también pide la razón del cambio. */
export function ElegirProyecto(props: {
  visible: boolean;
  proyectos: Proyecto[];
  motivos: Motivo[];
  pedirMotivo: boolean;
  excluir?: string | null;
  onListo: (r: { proyectoId: string; motivo: string | null; nota: string | null } | null) => void;
}) {
  const [busca, setBusca] = useState('');
  const [proyecto, setProyecto] = useState<string | null>(null);
  const [motivo, setMotivo] = useState<string | null>(null);
  const [nota, setNota] = useState('');

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return props.proyectos.filter(
      (p) => p.id !== props.excluir && (!q || p.nombre.toLowerCase().includes(q) || (p.clave ?? '').toLowerCase().includes(q)),
    );
  }, [busca, props.proyectos, props.excluir]);

  const listo = proyecto && (!props.pedirMotivo || (motivo && (motivo !== 'otro' || nota.trim())));

  const cerrar = (r: Parameters<typeof props.onListo>[0]) => {
    setBusca('');
    setProyecto(null);
    setMotivo(null);
    setNota('');
    props.onListo(r);
  };

  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={() => cerrar(null)}>
      <View style={[s.pantalla, s.contenido, { paddingTop: 50 }]}>
        <Text style={s.titulo}>{props.pedirMotivo ? 'Cambiar de proyecto' : '¿En qué proyecto inicias?'}</Text>
        <TextInput style={s.input} placeholder="Buscar proyecto" value={busca} onChangeText={setBusca} />
        <FlatList
          style={{ flexGrow: 0, maxHeight: props.pedirMotivo ? 260 : 460 }}
          data={lista}
          keyExtractor={(p) => p.id}
          ListEmptyComponent={<Text style={s.subtitulo}>No hay proyectos activos.</Text>}
          renderItem={({ item }) => (
            <Pressable
              onPress={() => setProyecto(item.id)}
              style={[s.tarjeta, { marginBottom: 8 }, proyecto === item.id && { borderColor: colores.primario, borderWidth: 2 }]}
            >
              <Text style={s.grande}>{item.nombre}</Text>
              {item.clave ? <Text style={s.subtitulo}>{item.clave}</Text> : null}
            </Pressable>
          )}
        />
        {props.pedirMotivo && (
          <>
            <Text style={s.etiqueta}>Motivo del cambio</Text>
            <View style={[s.fila, { flexWrap: 'wrap' }]}>
              {props.motivos.map((m) => (
                <Pressable key={m.clave} onPress={() => setMotivo(m.clave)} style={[s.chip, motivo === m.clave && s.chipActivo]}>
                  <Text style={{ color: motivo === m.clave ? '#fff' : colores.texto }}>{m.nombre}</Text>
                </Pressable>
              ))}
            </View>
            {motivo === 'otro' && <TextInput style={s.input} placeholder="Explica el motivo" value={nota} onChangeText={setNota} />}
          </>
        )}
        <Boton
          titulo="Continuar"
          deshabilitado={!listo}
          onPress={() => cerrar({ proyectoId: proyecto!, motivo: props.pedirMotivo ? motivo : null, nota: nota.trim() || null })}
        />
        <Boton titulo="Cancelar" secundario onPress={() => cerrar(null)} />
      </View>
    </Modal>
  );
}
