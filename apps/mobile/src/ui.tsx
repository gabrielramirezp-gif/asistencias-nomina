import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';

export const colores = {
  fondo: '#F5F4F0',
  tarjeta: '#FFFFFF',
  texto: '#1F2328',
  suave: '#5B6470',
  primario: '#1F4E79',
  verde: '#1E7B4F',
  ambar: '#B26A00',
  rojo: '#B42318',
  borde: '#DADDE1',
};

export function Boton(props: {
  titulo: string;
  onPress: () => void;
  color?: string;
  deshabilitado?: boolean;
  cargando?: boolean;
  secundario?: boolean;
  style?: ViewStyle;
}) {
  const color = props.color ?? colores.primario;
  const inactivo = props.deshabilitado || props.cargando;
  return (
    <Pressable
      onPress={props.onPress}
      disabled={inactivo}
      style={({ pressed }) => [
        s.boton,
        props.secundario ? { backgroundColor: 'transparent', borderWidth: 2, borderColor: color } : { backgroundColor: color },
        (pressed || inactivo) && { opacity: 0.6 },
        props.style,
      ]}
    >
      {props.cargando ? (
        <ActivityIndicator color={props.secundario ? color : '#fff'} />
      ) : (
        <Text style={[s.botonTexto, props.secundario && { color }]}>{props.titulo}</Text>
      )}
    </Pressable>
  );
}

export function Tarjeta({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.tarjeta, style]}>{children}</View>;
}

export const s = StyleSheet.create({
  pantalla: { flex: 1, backgroundColor: colores.fondo },
  contenido: { padding: 20, gap: 14 },
  titulo: { fontSize: 24, fontWeight: '700', color: colores.texto },
  subtitulo: { fontSize: 16, color: colores.suave },
  etiqueta: { fontSize: 14, color: colores.suave, marginBottom: 4 },
  texto: { fontSize: 16, color: colores.texto },
  grande: { fontSize: 20, fontWeight: '600', color: colores.texto },
  input: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: colores.borde,
    borderRadius: 10,
    padding: 14,
    fontSize: 18,
  },
  boton: { borderRadius: 12, paddingVertical: 18, paddingHorizontal: 16, alignItems: 'center' },
  botonTexto: { color: '#fff', fontSize: 18, fontWeight: '700' },
  tarjeta: { backgroundColor: colores.tarjeta, borderRadius: 14, padding: 16, gap: 8, borderWidth: 1, borderColor: colores.borde },
  fila: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  chip: { paddingVertical: 10, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1, borderColor: colores.borde, backgroundColor: '#fff' },
  chipActivo: { backgroundColor: colores.primario, borderColor: colores.primario },
  error: { color: colores.rojo, fontSize: 15 },
});

export function horaCorta(iso: string): string {
  return new Date(iso).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' });
}

export const NOMBRE_TIPO: Record<string, string> = {
  entrada: 'Entrada',
  salida: 'Salida',
  inicio_descanso: 'Salida a descanso',
  fin_descanso: 'Regreso de descanso',
  cambio_proyecto: 'Cambio de proyecto',
};
