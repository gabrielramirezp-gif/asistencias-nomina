import type { Session } from '@supabase/supabase-js';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Text, View } from 'react-native';
import { cargarPerfil, type Perfil } from './src/datos';
import { borrarTodo, contarPendientes } from './src/db';
import { Checador } from './src/pantallas/Checador';
import { Login } from './src/pantallas/Login';
import { Tienda } from './src/pantallas/Tienda';
import { supabase } from './src/supabase';
import { sincronizar } from './src/sync';
import { Boton, s } from './src/ui';

export default function App() {
  const [sesion, setSesion] = useState<Session | null | undefined>(undefined);
  const [perfil, setPerfil] = useState<Perfil | null | undefined>(undefined);
  const [tienda, setTienda] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSesion(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, ses) => setSesion(ses));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (sesion) cargarPerfil().then(setPerfil);
    else if (sesion === null) setPerfil(null);
  }, [sesion]);

  // Sincroniza cada minuto y al volver a abrir la app.
  useEffect(() => {
    const t = setInterval(() => sincronizar(), 60_000);
    const sub = AppState.addEventListener('change', (st) => st === 'active' && sincronizar());
    return () => {
      clearInterval(t);
      sub.remove();
    };
  }, []);

  const salir = async () => {
    await sincronizar();
    if (contarPendientes() > 0) {
      alert('Hay checadas sin enviar. Conéctate a internet antes de cerrar sesión.');
      return;
    }
    borrarTodo();
    await supabase.auth.signOut();
  };

  let contenido;
  if (sesion === undefined || (sesion && perfil === undefined)) {
    contenido = (
      <View style={[s.pantalla, { justifyContent: 'center' }]}>
        <ActivityIndicator size="large" />
      </View>
    );
  } else if (!sesion) {
    contenido = <Login />;
  } else if (!perfil) {
    contenido = (
      <View style={[s.pantalla, s.contenido, { justifyContent: 'center' }]}>
        <Text style={s.grande}>Tu usuario no está dado de alta en ninguna empresa.</Text>
        <Boton titulo="Cerrar sesión" onPress={salir} />
      </View>
    );
  } else if (tienda || !perfil.trabajadorId) {
    contenido = perfil.checadoAsistido || ['administrativo', 'administrador', 'direccion'].includes(perfil.rol) ? (
      <Tienda perfil={perfil} onVolver={() => (perfil.trabajadorId ? setTienda(false) : salir())} />
    ) : (
      <View style={[s.pantalla, s.contenido, { justifyContent: 'center' }]}>
        <Text style={s.grande}>Tu usuario no tiene ficha de trabajador. Pide a administración que la ligue.</Text>
        <Boton titulo="Cerrar sesión" onPress={salir} />
      </View>
    );
  } else {
    const puedeTienda = perfil.checadoAsistido || ['administrativo', 'administrador', 'direccion'].includes(perfil.rol);
    contenido = <Checador perfil={perfil} onModoTienda={puedeTienda ? () => setTienda(true) : undefined} onSalir={salir} />;
  }

  return (
    <>
      {contenido}
      <StatusBar style="dark" />
    </>
  );
}
