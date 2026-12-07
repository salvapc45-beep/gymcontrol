# GymControl — Fase 1

Sistema web multi-gimnasio para gimnasios de Venezuela: socios, planes, cobros en USD y Bs con tasa BCV, comprobantes de pago móvil/Zelle/Binance, check-in con QR y portal del socio (PWA instalable).

HTML + CSS + JavaScript sin compilar. Se sube tal cual a GitHub Pages o a Firebase Hosting.

## Probarlo ya (modo demo)

Mientras `js/config.js` no tenga `apiKey`, el sistema arranca en **modo demostración**: crea un gimnasio de ejemplo (Titán Fitness Club) con 4 planes, 30 socios, pagos del último mes, check-ins, 5 clases, 2 comprobantes por aprobar y una solicitud de registro. Todo se guarda solo en ese navegador.

Cuentas demo (contraseña `demo1234`):

| Rol | Correo |
|---|---|
| Dueño | dueno@titan.demo |
| Recepción | recepcion@titan.demo |
| Socio | socio@titan.demo |
| Superadmin | superadmin@gymcontrol.demo |

Para verlo en tu computadora: `python3 -m http.server 8080` en esta carpeta y abre http://localhost:8080. Con `?demo=1` en la URL se fuerza el modo demo aunque haya Firebase configurado.

## Conectar Firebase (plan Spark gratis)

1. **Crear el proyecto**: https://console.firebase.google.com → Agregar proyecto (Analytics no hace falta).
2. **App web**: Configuración del proyecto → Tus apps → `</>` → registra "GymControl" → copia el objeto `firebaseConfig` en `js/config.js`.
3. **Authentication** → Comenzar → Método de acceso → activa **Correo electrónico/contraseña**.
   En Authentication → Configuración → Dominios autorizados agrega tu dominio de GitHub Pages (ej. `tuusuario.github.io`).
4. **Firestore Database** → Crear base de datos → modo producción → ubicación `nam5` (o la más cercana).
5. **Reglas**: pestaña Reglas de Firestore → pega el contenido de `firestore.rules` → Publicar.
   (Con Firebase CLI: `firebase deploy --only firestore:rules,firestore:indexes`.)
6. **Primer superadmin**:
   - Authentication → Usuarios → Agregar usuario (tu correo y contraseña).
   - Copia el **UID** del usuario.
   - Firestore → Iniciar colección `superadmins` → ID del documento = ese UID → campo `nombre` (string) = tu nombre.
7. Entra a la app con ese correo: verás el panel **Plataforma**. Ahí creas cada gimnasio con su dueño (opcionalmente con datos de prueba para hacer la demostración).

### Plan Spark vs. Blaze
- **Spark (gratis)**: los comprobantes y fotos se comprimen (~150–300 KB) y se guardan dentro de Firestore. Todo lo de la Fase 1 funciona.
- **Blaze** (pago por uso, con capa gratuita): necesario para Storage y para las funciones programadas de alertas y tasa BCV (Fase 2). Al activarlo: pon `USE_STORAGE = true` en `js/config.js`, publica `storage.rules` y despliega `functions/`.

## Publicar

**GitHub Pages**: Settings → Pages → Deploy from branch → `main` / root. Queda en `https://tuusuario.github.io/gymcontrol/`.

**Firebase Hosting** (opcional):
```bash
npm i -g firebase-tools
firebase login
firebase use --add            # elige tu proyecto
firebase deploy --only hosting,firestore
```

Cambia `VERSION` en `sw.js` en cada despliegue para que los celulares descarguen la versión nueva.

## Cómo está organizado

```
index.html            entrada única (rutas con #/)
css/app.css           estilos (oscuro, acento del gimnasio, responsive)
js/config.js          configuración de Firebase y modo demo
js/app.js             arranque, rutas, menú lateral / barra inferior
js/core/              datos (Firebase o demo), sesión y roles, reglas de negocio,
                      utilidades (fechas Caracas, validaciones VE), UI, WhatsApp aislado
js/modules/           login, inicio, socios, cobros, check-in, planes,
                      configuración, superadmin, auto-registro, activar portal, portal/
js/seed.js            datos de prueba
firestore.rules       seguridad por gimnasio y rol
storage.rules         seguridad de Storage (para Blaze)
functions/            funciones programadas (Fase 2, preparadas)
vendor/               Chart.js, html5-qrcode, qrcode-generator, SheetJS, jsPDF (locales)
tools/build-icons.cjs genera js/core/icons.js con los iconos Lucide usados
```

## Datos (Firestore)

```
superadmins/{uid}
userIndex/{uid}              { gymId, role, memberId? }
exchangeRates/{fecha}        tasa BCV global (Fase 2)
gyms/{gymId}                 nombre, logo, colores, horario, planSistema, estadoSuscripcion, datosPago, configAlertas, reglamento
  staff/{uid}                { nombre, email, role, activo }
  members/{id}               ficha, planId, fechaInicio, fechaVence, estado, deudaUSD, qrToken, ultimaVisita
  plans/{id}                 tipo, precioUSD, duracionDias, horarioPermitido
  payments/{id}              montoUSD, montoBs, tasa, metodo, referencia, comprobanteURL, estado, venceAntes/venceDespues
  checkins/{id}              memberId, ts, resultado, motivo
  rates/{fecha}              tasa del día registrada por el gimnasio
  signupRequests/{uid}       auto-registros por aprobar
  memberInvites/{token}      invitaciones al portal (un solo uso, 14 días)
  auditLog/{id}              acción, usuario, antes, después, fecha
  classes, bookings, routines, measurements, products, sales, cashClosings, notifications  (Fase 2)
```

## Reglas del negocio

- **Estado** (se calcula siempre en pantalla): `por_vencer` = vence en 3 días o menos; `vencido` = pasó la fecha; `inactivo` = más de 60 días vencido o sin plan; `congelado`.
- **Renovación al aprobar un pago**: si seguía activo, suma desde su fecha de vencimiento; si estaba vencido, desde hoy. Si paga menos del precio, la diferencia queda como deuda. Los abonos bajan la deuda.
- **Anular** (solo dueño): devuelve el vencimiento a la fecha anterior si fue su último pago y revierte la deuda.
- **Check-in**: verde (al día), amarillo (vence en ≤3 días o tiene deuda: pasa con aviso), rojo (vencido, congelado, inactivo o fuera del horario del plan).
- **QR del socio**: `GC1|gymId|memberId|token`. No contiene la cédula; el token es aleatorio y se puede regenerar.
- Toda acción sensible (cobro, aprobación, rechazo, anulación, cambio de precio, borrado, edición) queda en `auditLog`.

## Roles

| | Dueño | Recepción | Entrenador | Socio |
|---|---|---|---|---|
| Socios | ✔ | ✔ | ver | solo su ficha |
| Cobros y comprobantes | ✔ | ✔ (sin totales) | — | reportar los suyos |
| Anular pagos / cambiar precios / borrar | ✔ | — | — | — |
| Check-in | ✔ | ✔ | — | — |
| Configuración y usuarios | ✔ | — | — | — |

## Qué falta (fases siguientes)

Clases y reservas con lista de espera, entrenadores y comisiones, rutinas y medidas con gráficas, tienda e inventario, cierre de caja, pantalla de alertas con campana + función diaria de las 7:00 a. m., reportes con exportación a Excel/PDF, tasa BCV automática, cupones, envío por API oficial de WhatsApp Business. Ver `js/modules/fase2/README.md`.
