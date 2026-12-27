## Verifika2 Web

Portal público (listados, fichas, área de comprador y administración), conectado al servicio `lead-hub/` y al CRM de la agencia. El portal del propietario vive en el CRM («Mi venta»); `/owner/*` redirige a `/propietarios/acceso`, que lo explica.

### Rutas principales

- Landing/portal: `/`
- Inmuebles: `/inmuebles`
- Interés/contacto: `/interes`
- Publicar (demo): `/publicar`
- Acceso portal (si está protegido): `/acceso`
- Acceso de propietarios (explica el portal del CRM): `/propietarios/acceso`
- Healthcheck: `/healthz`
- Debug Lead Hub: `/api/debug/lead-hub`

### Desarrollo local

```bash
npm install
npm run dev
```

Abrir `http://localhost:3000`.

### Variables de entorno (Render)

**Conexión con Lead Hub (recomendado)**

- `LEADS_WEBHOOK_URL` = `https://lead-hub.onrender.com/v1/leads` (o `LEAD_HUB_URL`)
- `LEADS_WEBHOOK_TOKEN` = mismo valor que `HUB_TOKEN` (o `LEAD_HUB_TOKEN`)
- Correo (avisos y códigos de comprador): `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `AVISOS_FROM`. Sin `SMTP_HOST` y `AVISOS_FROM` no se envía nada: los códigos los genera la agencia en `/admin/buyers`

**Protección por contraseña del portal (opcional, recomendable en beta)**

- `PORTAL_PASSWORD` = contraseña
- `PORTAL_AUTH_SECRET` = secreto largo aleatorio (HMAC)

**Sesiones del área de comprador**

- `BUYER_SESSION_SECRET` = secreto largo aleatorio (si falta, se usa `OWNER_SESSION_SECRET`, el nombre antiguo)

### Lead Hub

Ver `lead-hub/README.md` para endpoints y variables.
