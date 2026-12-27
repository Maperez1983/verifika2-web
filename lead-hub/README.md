# Verifika2 Lead Hub

Servicio operativo para captar leads del portal, alimentar el CRM, gestionar accesos privados y controlar servicios premium por operación.

## Endpoints

Todas las rutas `/v1/*` pasan por una única comprobación del token (`requireHubToken` en `auth.js`, montada en `server.js` delante de `/v1`): no hace falta repetirla en cada ruta. Las únicas rutas fuera de `/v1` son `/healthz` y `/readyz`, sin datos personales; `test/auth-routes.test.js` falla si se añade otra.

- `GET /healthz` – healthcheck (incluye ping a Postgres)
- `POST /v1/leads` – ingesta de lead (requiere `Authorization: Bearer <HUB_TOKEN>`)
- `POST /v1/crm-contacts` – persiste de forma idempotente y entrega un contacto a `/api/portal_contacto`
- `POST /v1/crm-contacts/retry` – ejecuta un lote pendiente o reencola una DLQ con `{ "event_id": "..." }`
- `GET /v1/crm-contacts/status` – recuentos y fallos operativos sin datos personales
- `GET /v1/leads/recent` – últimos leads (requiere `Authorization: Bearer <HUB_TOKEN>`)
- `GET /v1/leads/search?listing_id=...` – leads por inmueble (opcional `intent=visita|info|contacto`)
- `POST /v1/leads/:id/status` – actualizar estado/resultado (visitas y seguimiento)
- `GET /v1/buyers` – compradores con acceso privado
- `POST /v1/buyers/create_code` – generar/actualizar acceso de comprador y servicios globales
- `POST /v1/buyers/access` – crear el acceso de un correo; devuelve el código solo al crearlo, para que el portal lo envíe a ese correo
- `POST /v1/buyers/access/discard` – deshacer ese acceso si el correo no ha salido
- `POST /v1/buyers/verify` – validar acceso de comprador
- `GET /v1/buyers/leads?contact=...` – intereses y solicitudes del comprador
- `GET /v1/owners` – propietarios con acceso privado
- `POST /v1/owners` – crear/actualizar propietario por código (requiere `Authorization: Bearer <HUB_TOKEN>`)
- `POST /v1/owners/create_code` – generar acceso de propietario con inmuebles asignados
- `POST /v1/owners/verify` – validar código y devolver accesos (requiere `Authorization: Bearer <HUB_TOKEN>`)
- `GET /v1/operation_services` – servicios activados por inmueble y sujeto
- `POST /v1/operation_services` – activar/cambiar estado de tracking o verificación documental
- `GET /v1/service_audit` – auditoría de activaciones y cambios de estado
- `POST /v1/slack/test` – envía un mensaje de prueba a Slack (requiere `Authorization: Bearer <HUB_TOKEN>`)
- `POST /v1/events/view` – incrementa vistas por `listing_id`
- `POST /v1/alerts` – aviso por correo del portal, pendiente de confirmar
- `POST /v1/alerts/confirm|list|remove|withdraw-contact` – lo que hace la persona con la llave de su correo
- `POST /v1/alerts/due|claim|discard` – lo usa el envío del portal
- `GET /v1/alerts/summary` – qué se busca, y el correo solo de quien aceptó el contacto
- `GET /v1/metrics?listing_id=...` – vistas + contadores (leads/visitas)
- `GET /v1/documents?listing_id=...` – checklist documental
- `POST /v1/documents` – crear solicitud documental
- `PATCH /v1/documents/:id` – actualizar estado documental
- `GET /v1/milestones?listing_id=...` – hitos/timeline
- `POST /v1/milestones` – crear hito
- `PATCH /v1/milestones/:id` – actualizar estado hito
- `GET /v1/signatures?listing_id=...` – solicitudes de firma
- `POST /v1/signatures` – crear solicitud de firma
- `PATCH /v1/signatures/:id` – actualizar estado de firma

## Variables de entorno (Render)

- `DATABASE_URL` (Render Postgres)
- `DATABASE_SSL_MODE` (opcional, por defecto `require`; usar `disable` solo en PostgreSQL local/efímero sin TLS)
- `HUB_TOKEN` (token compartido con el portal)
- `OWNER_CODE_SALT` (obligatorio) – salt para hashear códigos de acceso propietario
- `BUYER_CODE_SALT` (obligatorio si se separa del salt de propietario) – salt para accesos de comprador
- `SLACK_WEBHOOK_URL` (opcional) – notificación inmediata
- `CRM_LEADS_ENDPOINT` (opcional) – POST al CRM
- `CRM_CONTACT_ENDPOINT` (opcional) – endpoint CRM de contactos; por defecto deriva `/api/portal_contacto` del origen de `CRM_LEADS_ENDPOINT`
- `CRM_OUTBOX_MAX_ATTEMPTS` (opcional, por defecto `5`)
- `CRM_OUTBOX_RETRY_BASE_SECONDS` (opcional, por defecto `60`)
- `CRM_OUTBOX_WORKER_INTERVAL_MS` (opcional, por defecto `30000`; `0` desactiva el worker automático)
- `CRM_OUTBOX_RETRY_TTL_HOURS` (opcional, por defecto `168`; anonimiza pendientes/reintentos vencidos)
- `CRM_OUTBOX_DLQ_TTL_HOURS` (opcional, por defecto `720`; anonimiza DLQ vencida)
- `CRM_OUTBOX_SLO_SUCCESS_RATE` (opcional, por defecto `0.99`)
- `CRM_OUTBOX_SLO_MAX_PENDING_SECONDS` (opcional, por defecto `300`)
- `CRM_TOKEN` (opcional) – Bearer token para el CRM

## Operación del outbox CRM

- `GET /readyz` expone readiness y agregados sin PII (configuración, worker activo, base de datos, último éxito, edad y conteos); responde `503` si el worker está desactivado.
- `GET /v1/crm-contacts/metrics` requiere `HUB_TOKEN` y añade evaluación de SLO y estado de la alerta DLQ.
- El worker anonimiza automáticamente el `payload` vencido. Los registros pasan a `expired` y ya no se pueden reentregar.
- Si `SLACK_WEBHOOK_URL` está configurado, el worker envía una alerta agrupada por entradas nuevas en DLQ, sin IDs ni datos de contacto.

## Prueba de integración PostgreSQL

La prueba levanta y elimina un clúster PostgreSQL efímero local, arranca dos procesos worker concurrentes y no usa servicios ni datos de producción. Requiere `initdb` y `pg_ctl` en `PATH` (o `POSTGRES_BIN` apuntando a su directorio):

```bash
npm run test:postgres
```

Valida claim único, ACK perdido idempotente, lease de alertas DLQ, retención de un claim vivo, anonimización segura y el smoke HTTP de `/healthz`, `/readyz` y métricas protegidas.

## Conectar con `verifika2-web`

En el servicio del portal (Next.js), configurar:

- `LEADS_WEBHOOK_URL` = `https://<tu-lead-hub>/v1/leads`
- `LEADS_WEBHOOK_TOKEN` = el mismo valor que `HUB_TOKEN`

Si `LEADS_WEBHOOK_URL` no está configurada, el portal deja el lead en logs del propio servicio.

## Ejemplos (curl)

> Todos los endpoints `/v1/*` requieren `Authorization: Bearer <HUB_TOKEN>`.

```bash
export HUB_TOKEN="...tu token..."
```

**Ver configuración**

```bash
curl -sS -H "Authorization: Bearer $HUB_TOKEN" https://lead-hub.onrender.com/v1/config
```

**Crear/actualizar un propietario (código + inmuebles)**

```bash
curl -sS -H "Authorization: Bearer $HUB_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"Propietario Demo","contact":"owner@demo.com","code":"V2-ABCD-1234","listing_ids":["piso-centro-112m2"]}' \
  https://lead-hub.onrender.com/v1/owners
```

**Validar código de propietario**

```bash
curl -sS -H "Authorization: Bearer $HUB_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"code":"V2-ABCD-1234"}' \
  https://lead-hub.onrender.com/v1/owners/verify
```
