import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { Modal, Text, View } from 'react-native';
import { Boton, colores, s } from '../ui';

/** Cámara frontal a pantalla completa. Devuelve la ruta de la foto o null si se cancela. */
export function Selfie(props: { visible: boolean; titulo: string; onListo: (uri: string | null) => void }) {
  const [permiso, pedirPermiso] = useCameraPermissions();
  const camara = useRef<CameraView>(null);
  const [tomando, setTomando] = useState(false);

  const tomar = async () => {
    if (!camara.current) return;
    setTomando(true);
    try {
      const foto = await camara.current.takePictureAsync({ quality: 0.4, skipProcessing: false });
      props.onListo(foto?.uri ?? null);
    } finally {
      setTomando(false);
    }
  };

  return (
    <Modal visible={props.visible} animationType="slide" onRequestClose={() => props.onListo(null)}>
      <View style={{ flex: 1, backgroundColor: '#000' }}>
        {!permiso?.granted ? (
          <View style={[s.contenido, { flex: 1, justifyContent: 'center' }]}>
            <Text style={[s.grande, { color: '#fff' }]}>Se necesita la cámara para la selfie de checado.</Text>
            <Boton titulo="Permitir cámara" onPress={pedirPermiso} />
            <Boton titulo="Cancelar" secundario color="#fff" onPress={() => props.onListo(null)} />
          </View>
        ) : (
          <>
            <CameraView ref={camara} style={{ flex: 1 }} facing="front" />
            <View style={[s.contenido, { backgroundColor: '#000' }]}>
              <Text style={[s.grande, { color: '#fff', textAlign: 'center' }]}>{props.titulo}</Text>
              <Boton titulo="Tomar foto y checar" color={colores.verde} cargando={tomando} onPress={tomar} />
              <Boton titulo="Cancelar" secundario color="#fff" onPress={() => props.onListo(null)} />
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}
