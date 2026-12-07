# Módulos de las fases siguientes

Cada módulo nuevo es un archivo `js/modules/<nombre>.js` que exporta
`render(view, params, query)` y se registra en `ROUTES` y `NAV` de `js/app.js`.
Las colecciones y sus reglas ya existen en `firestore.rules`.

| Módulo | Archivo | Colecciones |
|---|---|---|
| Clases y reservas | `classes.js` | `classes`, `bookings` |
| Entrenadores y personal | `trainers.js` | `staff`, `classes` |
| Rutinas y progreso | `routines.js` | `routines`, `measurements` |
| Tienda | `store.js` | `products`, `sales` |
| Alertas (pantalla + campana) | `alerts.js` | `notifications` (las crea `functions/index.js`) |
| Reportes (Excel/PDF) | `reports.js` | `payments`, `checkins`, `members` |
| Caja (cierre por turno) | `cash.js` | `cashClosings`, `payments`, `sales` |

El envío de WhatsApp siempre pasa por `sendWhatsApp()` en `js/core/whatsapp.js`.
