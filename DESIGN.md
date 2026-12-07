# Design

Mundo visual de GymControl (derivado del build de la Fase 1).

## Mundo
Piso de gimnasio de noche: fondo grafito, texto color tiza, un solo acento que pone cada gimnasio. La firma del producto es el veredicto de la puerta: la pantalla completa se inunda de verde, ámbar o rojo desde el marco del escáner.

## Color
- Fondo `#0f1012`, rail `#131417`, paneles `#17191c` / `#1e2125` / `#262a2f`, líneas `#2a2e34` / `#353a41`.
- Texto tiza `#f1efe9`, secundarios `#bdbab2`, `#8f8c85`, `#6a6862`.
- Acento: `--accent` (por defecto `#ff6b2c`), solo para acciones primarias, navegación activa, foco y selección. Texto sobre acento se calcula por luminancia.
- Estados (siempre con icono y palabra): ok `#2fd27a`, aviso `#f5c542`, mal `#ff4d4f` (veredicto rojo `#d42a2d` para contraste ≥4.5:1 con blanco), info `#7aa7ff`.

## Tipografía
Inter variable (auto-hospedada, fijada por el brief). Cifras tabulares en todo dato. Cifras grandes 760–860 de peso con tracking −0.03/−0.04em (ledger, veredicto, días del plan). Cuerpo 15px.

## Componentes
- Paneles 18px de radio, sin tarjetas anidadas; listas como filas con divisor.
- Ledger: una tira dividida (no tarjetas iguales) + barra de composición de socios.
- Pills de estado 26px; botones 42/54/64px (lg/xl en check-in y cobro).
- Diálogos centrados en escritorio; hojas inferiores en celular; panel lateral para la ficha del socio.
- Menú lateral ≥861px; barra inferior con botón central de check-in en celular; el portal del socio siempre usa barra inferior.

## Movimiento
Ease-out exponencial `cubic-bezier(.16,1,.3,1)`, 160/240/420ms. Una entrada orquestada por vista, crossfade con View Transitions entre rutas, cifras que cuentan una sola vez, veredicto con `clip-path: circle()` + temporizador que se vacía. `prefers-reduced-motion` respetado.
