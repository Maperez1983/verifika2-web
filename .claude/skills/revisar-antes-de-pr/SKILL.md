---
name: revisar-antes-de-pr
description: Lanza a la vez los tres revisores de Verifika2 (seguridad y RGPD, textos y promesas, UX en móvil) sobre el cambio actual, corrige lo que encuentren y resume el resultado para el PR. Úsala antes de abrir o actualizar un PR.
---

# Revisar antes del PR

## 1. Preparar el cambio

Asegúrate de que todo está guardado en la rama y obtén el diff contra `main`:

```bash
git fetch origin main
git diff origin/main...HEAD --stat
```

Decide qué revisores hacen falta:

| Si el cambio toca… | Revisor |
| --- | --- |
| rutas (`app/api/`, `lead-hub/`), formularios, sesiones, cookies, variables de entorno, scripts o tests | `revisor-seguridad-rgpd` |
| cualquier texto visible (páginas, componentes, mensajes de error, correos) | `revisor-textos-y-promesas` |
| páginas o componentes visibles | `revisor-ux-movil` |

Ante la duda, lanza los tres.

## 2. Lanzar los revisores en paralelo

Lanza los revisores elegidos **en un mismo mensaje**, para que trabajen a la vez. A cada uno dale: la rama, el comando del diff (`git diff origin/main...HEAD`), una frase sobre qué pretende el cambio y, al de UX, la lista de rutas afectadas. No les des tus conclusiones: deben mirar con ojos limpios.

## 3. Corregir y repetir

- Corrige todo lo marcado **BLOQUEA**.
- Para cada **REVISAR**, corrígelo o explica en el PR por qué no.
- Los **MENOR** se corrigen si son baratos.

Tras corregir, vuelve a lanzar solo los revisores que tenían hallazgos BLOQUEA o REVISAR. Repite hasta que ninguno bloquee (máximo tres vueltas; si sigue bloqueando, para y explícalo en el PR).

## 4. Resumen para el PR

Añade al PR una sección:

```
## Revisión
- Seguridad y RGPD: OK / N hallazgos, resueltos así: …
- Textos y promesas: …
- UX móvil: … (páginas revisadas)
- Pendiente para decidir: …
```
