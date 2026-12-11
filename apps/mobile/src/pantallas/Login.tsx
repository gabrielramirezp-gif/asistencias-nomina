import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Text, TextInput } from 'react-native';
import { supabase, usuarioACorreo } from '../supabase';
import { Boton, s } from '../ui';

export function Login() {
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const entrar = async () => {
    setCargando(true);
    setError(null);
    const { error } = await supabase.auth.signInWithPassword({ email: usuarioACorreo(usuario), password: clave });
    setCargando(false);
    if (error) setError('Usuario o contraseña incorrectos, o no hay internet.');
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[s.pantalla, s.contenido, { justifyContent: 'center' }]}>
      <Text style={s.titulo}>Checador</Text>
      <Text style={s.subtitulo}>Entra con el usuario que te dio administración. Solo se pide una vez.</Text>
      <TextInput style={s.input} placeholder="Usuario" autoCapitalize="none" autoCorrect={false} value={usuario} onChangeText={setUsuario} />
      <TextInput style={s.input} placeholder="Contraseña" secureTextEntry value={clave} onChangeText={setClave} />
      {error && <Text style={s.error}>{error}</Text>}
      <Boton titulo="Entrar" cargando={cargando} deshabilitado={!usuario || !clave} onPress={entrar} />
    </KeyboardAvoidingView>
  );
}
