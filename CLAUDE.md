@AGENTS.md

# Verifika2: guía para trabajar en este repositorio

Lee esto entero antes de cambiar nada. Si algo de aquí deja de ser cierto, corrígelo en el mismo PR.

## Qué es Verifika2

Portal inmobiliario de Grupo Modernia cuya promesa es la **verificación**: cada anuncio enseña qué está comprobado y qué falta, para que comprador y propietario operen con menos incertidumbre documental. Vendemos confianza y seguridad jurídica, así que un texto que promete algo que el sistema no hace es un fallo grave, no un detalle.

Para quién:

- **Comprador**: busca en `/inmuebles`, pide información o visita desde la ficha (`/interes`), recibe un código en su correo (o se lo pide a la agencia, si no deja correo o el portal no tiene el envío configurado) y entra a su área privada (`/comprador`) tras aceptar el tratamiento de datos.
- **Propietario**: quiere vender (`/publicar`, `/propietarios`). Su portal privado ya **no** está aquí: es el del CRM («Mi venta»), con un enlace que envía la agencia.
- **Agencia / equipo comercial**: administra compradores, leads, inmuebles y servicios desde `/admin`.

Los anuncios y las siete comprobaciones de cada uno vienen del CRM de la agencia (`comprobaciones_del_anuncio`): agencia identificada, disponibilidad confirmada, encargo firmado, nota simple, cargas según la nota simple, certificado energético y documentación revisada. «Consta» significa que figura en la ficha de la agencia; «Pendiente» no es un defecto del inmueble. Las cargas llevan su propio texto («Sin cargas» / «Con cargas», con la fecha de la nota): el CRM solo da el visto bueno con la nota en la ficha y de no más de tres meses, y no manda cuáles son.

## Arquitectura

```
Navegador ──► Portal Next.js 16 (este repo, raíz) ──► CRM de la agencia (/api/portal_*)
                     │
                     └──► lead-hub/ (Express + Postgres, Render) ──► CRM (outbox con reintentos), Slack
```

- `app/`: páginas y rutas API (App Router). `proxy.ts` hace de middleware: contraseña beta del portal, acceso admin y apagado del antiguo portal de propietario.
- `components/portal/` y `lib/portal/`: la parte para mirar casas (portada, buscador por frases, descubrir, guardados, ¿Cuánto cuesta?). Trabajan con `Tarjeta`, el anuncio reducido que viaja al navegador. Los filtros viven en la dirección y los guardados, solo en `localStorage`.
- `lib/avisos/` y `instrumentation.ts`: avisos por correo (casas nuevas de una búsqueda y bajadas de precio). El portal compara y envía cada hora, de 9 a 21; el lead-hub (`alerts.js`) guarda. Necesita `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` y `AVISOS_FROM` en Render: sin `SMTP_HOST` y `AVISOS_FROM`, el portal no ofrece avisos ni envía códigos de comprador (`lib/accesoComprador.ts`); en ese caso los genera la agencia en `/admin/buyers`.
- `lib/crmPortal.ts`: lectura de anuncios del CRM. Sin `CRM_PORTAL_ORIGIN` falla a propósito fuera de Render, para no leer producción por error.
- `lib/leadHub.ts`: llamadas al lead-hub con `Authorization: Bearer <token>`.
- `lead-hub/server.js`: leads, compradores, consentimientos, servicios por operación y outbox hacia el CRM (`crm-contact-outbox.js`). Ver `lead-hub/README.md`.
- Desplegado en Render: el portal y el lead-hub son servicios separados.

## Comandos

```bash
npm ci                       # dependencias del portal
npx tsc --noEmit             # tipos
npm run lint                 # ESLint (ignora lead-hub/)
CRM_PORTAL_ORIGIN=http://127.0.0.1:9 npm run build   # el build exige CRM_PORTAL_ORIGIN
npm run test:qa              # prueba de extremo a extremo contra un CRM simulado (compila antes)
cd lead-hub && npm ci && npm test    # tests del lead-hub (node --test)
```

La CI (`.github/workflows/ci.yml`) ejecuta todo esto en cada PR. Nada se fusiona en rojo.

Al editar código, un hook (`.claude/hooks/comprobar-cambio.mjs`) pasa `tsc` y ESLint (o `node --check` en `lead-hub/`) y te devuelve los errores: corrígelos antes de seguir.

Al terminar, la **puerta final** (`.claude/hooks/puerta-final.mjs`, hook `Stop`) no te deja dar el trabajo por acabado si hay cambios de código y falla `tsc`, ESLint, los tests del lead-hub (si lo has tocado) o `qa-smoke` (si has tocado páginas, rutas o la propia prueba). Bloquea como mucho 4 veces seguidas; si sigue fallando, explica al usuario qué falla. También avisa si has modificado pruebas que ya existían: eso se justifica en el PR.

## Reglas del producto

1. **Ningún texto promete una verificación, garantía o sello que el sistema no compruebe.** Si una página nombra una comprobación, tiene que existir en los datos. Ante la duda, di menos.
2. **Ningún dato personal** (nombre, teléfono, email, DNI) va a logs, a Slack ni a mensajes de error. Los recuentos y estados, sí.
3. **Toda ruta del lead-hub y toda ruta `/api/admin`** comprueba la autenticación. No copies una comprobación nueva a mano: usa la común.
4. **Consentimientos RGPD**: cualquier formulario que recoja datos lleva aviso de privacidad, casilla de aceptación y guarda la versión del aviso aceptada (`privacy_version`). No marques casillas por defecto.
5. **Español de España, tuteando** en los textos de cara al usuario, con comillas «» y decimales con coma (`120,5 m²`).
6. **Secretos fuera del repo**: el repositorio es público. Contraseñas, tokens y salts van en variables de entorno de Render. En pruebas, valores aleatorios o inventados.
7. **Antes de tocar Next.js**, lee la guía correspondiente en `node_modules/next/dist/docs/` (ver `AGENTS.md`): esta versión cambia APIs.

## Portal de propietario: está en el CRM

El antiguo portal de propietario de esta web se ha retirado. `proxy.ts` conserva las reglas que mandan los enlaces viejos (`/owner/*`, `/api/owner*`, `/admin/owners`) a `/propietarios/acceso` o responden 410. No vuelvas a crear páginas de propietario aquí: su portal es el del CRM («Mi venta»).

## Cómo trabajar

- Cada bug corregido deja una prueba que lo reproduce (en `scripts/qa-smoke.mjs` para el portal, en `lead-hub/test/` para el hub).
- Cada recorrido de usuario (comprador, propietario, agencia) tiene su caso en `qa-smoke`. Si cambias un recorrido, actualiza su caso.
- PR pequeños, en español, que expliquen el porqué y cómo se ha probado.
- Comentarios en el código en español, explicando el porqué cuando no es obvio.
