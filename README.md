# Asistencias y nómina

Sistema multiempresa de checado (registro electrónico de jornada, LFT art. 132 fr. XXXIV) y nómina semanal (corte jueves, pago viernes).

| Carpeta | Qué es |
| --- | --- |
| `supabase/migrations` | Base de datos: tablas, seguridad por empresa (RLS), geocercas, checado asistido con PIN, aprobación de Dirección |
| `supabase/configuracion_inicial.sql` | Crea tu organización, las 4 empresas y los horarios de taller y ventas |
| `packages/core` | Motor de horas: jornadas, extras dobles/triples según el tope del año, retardos, faltas y horas por proyecto (con pruebas) |
| `apps/mobile` | App de checado (Android y iPhone): selfie, GPS, funciona sin señal, cambio de proyecto con motivo, modo tienda |
| `apps/web` | Panel: semana y aprobación, checadas con foto, proyectos, trabajadores, sitios |

## Puesta en marcha del piloto (10 trabajadores)

### 1. Supabase (base de datos, gratis)
1. Crea una cuenta en https://supabase.com y un proyecto nuevo (región: West US).
2. En **SQL Editor**, pega y ejecuta todo `supabase/migrations/20261211000000_init.sql`.
3. En **Authentication > Users > Add user**, crea tu usuario con tu correo y contraseña (marca "Auto confirm").
4. En **SQL Editor**, abre `supabase/configuracion_inicial.sql`, cambia tu correo y los nombres de las empresas, y ejecútalo.
5. En **Project Settings > API** copia: `Project URL`, `anon public` y `service_role` (esta última es secreta).

### 2. Panel web (Vercel, gratis)
1. Entra a https://vercel.com con tu cuenta de GitHub e importa este repositorio.
2. En "Root Directory" elige `apps/web`.
3. Agrega las variables `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY`.
4. Deploy. Después puedes apuntar un subdominio de Banahosting (por ejemplo `panel.tudominio.com`) con un registro CNAME a Vercel.

En el panel: da de alta **Sitios** (pega las coordenadas de Google Maps del taller y la tienda), **Proyectos** activos y **Trabajadores** (con usuario para la app o solo PIN para checar en tienda).

### 3. App móvil
- **Prueba rápida:** instala "Expo Go" en el celular. En una computadora con Node 22: `cd apps/mobile`, copia `.env.example` a `.env` con tus datos, `npx expo start` y escanea el código QR.
- **Piloto real (Android):** `npx eas build -p android --profile preview` genera un APK que se instala directo en los celulares.
- **iPhone:** requiere cuenta de Apple Developer (99 USD/año) y se distribuye por TestFlight.

## Desarrollo

```bash
npm install
npm test            # pruebas del motor de horas
npm run typecheck
```

## Reglas legales cargadas

`parametros_legales` guarda el tope semanal por año (2027: 46 h, 2028: 44, 2029: 42, 2030: 40), horas extra dobles por semana (9, 9, 10, 11, 12), salario mínimo y UMA. Se actualizan con SQL, sin cambiar código.
