---
name: nueva-funcionalidad
description: Guía para construir una funcionalidad o un arreglo en Verifika2 de principio a fin, con criterios de aceptación y prueba antes del código. Úsala cuando te pidan una funcionalidad nueva, un cambio de comportamiento o la corrección de un bug.
---

# Nueva funcionalidad en Verifika2

Sigue los pasos en orden. No escribas código de producción antes del paso 4.

## 1. Entender el encargo

Resume en dos o tres frases: qué se pide, **para quién** (comprador, propietario o agencia) y qué problema le resuelve. Si el encargo es ambiguo, elige la lectura más probable y dila en el PR.

## 2. Criterios de aceptación

Escribe de 3 a 7 criterios comprobables, en la forma «Cuando <situación>, <usuario> ve / puede <resultado>». Incluye al menos un caso de error. Revisa los criterios contra las reglas del producto de `CLAUDE.md`, sobre todo:

- ¿Promete algo que el sistema no comprueba?
- ¿Recoge datos personales? Entonces lleva aviso de privacidad, casilla sin marcar y `privacy_version`.
- ¿Añade rutas? Entonces usan la autenticación común.

## 3. Plan

Lista los ficheros que vas a tocar y por qué. Si toca Next.js, lee antes la guía correspondiente en `node_modules/next/dist/docs/`. No toques el código retirado del antiguo portal de propietario.

## 4. Prueba que falla

Antes del código, escribe la prueba que demuestra el criterio principal (o el bug):

- Portal: un caso nuevo en `scripts/qa-smoke.mjs` (amplía el CRM simulado si hace falta).
- Lead-hub: un test en `lead-hub/test/` con `node --test`.

Ejecútala y comprueba que **falla por el motivo esperado**.

## 5. Implementación

Cambios pequeños. El hook de `.claude/settings.json` te devolverá errores de tipos y lint tras cada edición: corrígelos al momento.

## 6. Verificación

```bash
npx tsc --noEmit && npm run lint
npm run test:qa
cd lead-hub && npm test     # si has tocado el lead-hub
```

Todo en verde, y la prueba del paso 4 ahora pasa.

## 7. Revisión

Ejecuta `/revisar-antes-de-pr` y resuelve lo que bloquee.

## 8. PR

En español: qué cambia y por qué, los criterios de aceptación con su estado, cómo se ha probado y lo que encontraron los revisores y cómo se resolvió.
