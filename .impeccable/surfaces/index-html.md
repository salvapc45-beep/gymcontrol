---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: []
---

# Surface: GymControl app (staff panel, check-in, member portal)

Mode: Operate. Audience: front desk, gym owner, members on phones. Build path: code-led (Operate surface).

## Direction contract

THESIS: The gym's front desk answered in one glance. Refuses the generic admin template (white sidebar, blue buttons, stat-card grid); the panel is the gym floor at night, and the door verdict owns the whole screen.

OWN-WORLD: Rubber-floor graphite ground (#0F1012 → #17191C → #1E2125), chalk-white text (#F1EFE9), hairline borders, one accent taken from the gym (default kettlebell orange #FF6B2C) used for primary actions, active nav and focus. State trio green #2FD27A / amber #F5C542 / red #FF4D4F, always with icon and word. Inter variable, tabular numerals, heavy tight figures for money and dates. Rounded 14–18px panels, no nested cards, list rows instead of card grids.

STORY: Reception finds a member in seconds, charges in USD with the BCV rate in Bs, approves screenshots, and lets people in. The owner sees money, active members and who is about to expire. The member carries a QR and reports payments.

FIRST VIEWPORT: Desktop: left rail nav with gym logo/name, main column opens on today's line (date, BCV rate, pending receipts) then income and membership figures as a single ledger strip, then "vencen pronto" list and income chart. Mobile: same content stacked, bottom bar with 4 destinations plus a centered check-in button. Primary action: "Cobrar" top-right / "Check-in" center of bottom bar.

FORM: Pinned by brief. seed: none (pinned) — "fondo oscuro elegante con un color de acento del gimnasio, tipografía moderna (Inter o Poppins), tarjetas con bordes redondeados, iconos (Lucide), estados con colores claros (verde/amarillo/rojo)" and "Menú lateral en computadora y barra inferior en celular".

Signature interaction: the check-in verdict floods the full screen in the state color, expanding from the scanner frame (clip-path circle), with photo, name, verdict word and reason, and a draining timer bar before returning to scan. Motion grammar: exponential ease-out 180–320ms, view-transition crossfade between routes, figures settle once on load.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
