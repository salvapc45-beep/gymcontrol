# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack
Static HTML + CSS + JavaScript ES modules, no build step (user's choice). Firebase JS SDK v10 from the gstatic CDN. Deploys as-is to GitHub Pages and Firebase Hosting. Firebase on the free Spark plan for now: images (receipts, member photos) are compressed client-side and stored inside Firestore; Storage and scheduled Cloud Functions are prepared for when the gym owner activates Blaze. Libraries: Chart.js, html5-qrcode, qrcode (generator), SheetJS, jsPDF, Lucide icons.

## Users
- **Recepción** of a Venezuelan gym: at the front desk, on a laptop or phone, between people walking in. Registers members, takes payments in USD/Bs, approves payment screenshots, checks people in.
- **Owner (dueño)**: checks the business from the phone — income, active members, who is about to expire, debt. Configures plans and prices.
- **Socio (member)**: on their phone. Shows their QR at the door, sees their plan and due date, reports a pago móvil/Zelle/Binance payment with a screenshot.
- **Trainer**: later phases (classes, routines).
- **Superadmin**: Salvador, the platform owner, who creates and suspends gyms.

## Product Purpose
GymControl replaces the notebook + WhatsApp + Excel routine Venezuelan gyms use to control memberships. Success: the front desk knows in one glance whether the person at the door is up to date, payments in mixed currencies are recorded with the day's BCV rate, and members renew without the gym chasing them.

## Positioning
Built for the Venezuelan reality: prices in USD, charges in Bs at the BCV rate, pago móvil/Zelle/Binance screenshots as proof, cédula as identity, WhatsApp as the channel. Sold by Salvador as a recurring SaaS (planSistema: básico/pro/box) to gyms, starting in Maracay.

## Operating Context
- Front desk is busy and often on a phone; check-in and payment screens need large targets.
- Multi-tenant: every gym's data lives under gyms/{gymId}; one user belongs to one gym.
- Interface language: Venezuelan Spanish. Time zone America/Caracas.

## Capabilities and Constraints
- Phase 1: login and roles, gym settings, plans, members (with self-registration), payments with BCV rate and receipts, QR check-in, member portal (Mi QR, Mi plan, Reportar pago, Mis pagos), owner home, security rules, seed data.
- Later phases: classes and bookings, trainers, routines, store, alerts (daily function + wa.me button, isolated sendWhatsApp()), reports, cash closing, full superadmin panel.
- Never use unofficial WhatsApp libraries.

## Brand Commitments
- Product name: GymControl. Each gym brings its own logo and accent color; the interface takes the gym's colors.
- User-pinned direction: sporty and clean, elegant dark background with the gym's accent color, Inter or Poppins, rounded cards, Lucide icons, clear green/yellow/red states, side menu on desktop and bottom bar on mobile.

## Evidence on Hand
No real gym client yet; it is built as a sales demo. No testimonials, logos or customer data exist — seed data is fictional and must read as such.

## Product Principles
1. The answer at the door must be instant and unmistakable: green, yellow or red, with the reason.
2. Money is shown in USD first, Bs at the day's rate second; the rate used is always recorded.
3. Each role sees only what its job needs; sensitive actions leave an audit trail.
4. Works on a cheap Android phone over a slow connection.

## Accessibility & Inclusion
State colors are always paired with an icon and a word, never color alone. Large touch targets on check-in and payment screens.
