import { createHash } from "node:crypto";
import sharp from "sharp";
import { crmOrigin } from "@/lib/crmPortal";
import { RUTA_DE_FOTO_DEL_CRM } from "@/lib/portal/foto";

// Fotos de los anuncios, ya encogidas y guardadas en memoria.
//
// La dirección de una foto en el CRM es una posición («la 2 de este piso»), así que no
// sirve para saber si una copia sigue valiendo. Lo que sí la identifica es el fichero al
// que el CRM manda: por eso se le pregunta siempre (como mucho, una vez por minuto) y la
// copia va por fichero. Si la agencia quita la foto o cambia el orden, la copia vieja
// deja de salir sola.

// La prueba automática la acorta para no esperar un minuto.
const VIGENCIA_DE_LA_CONSULTA = Number(process.env.FOTOS_CONSULTA_MS) || 60_000;
const VIGENCIA_DEL_NO_HAY = Math.min(15_000, VIGENCIA_DE_LA_CONSULTA);
const VIGENCIA_DE_LA_COPIA = 24 * 60 * 60_000;
const MEMORIA_MAXIMA = 64 * 1024 * 1024;
const COLA_MAXIMA = 80;
const ESPERA_MAXIMA = 8_000;
const PESO_MAXIMO_DEL_ORIGINAL = 25 * 1024 * 1024;

export type FotoLista = { bytes: Buffer<ArrayBuffer>; etiqueta: string };
export type Formato = "webp" | "jpeg";
type Origen = { huella: string; url: string; directa?: boolean };

// El servidor tiene 512 MB: sin la caché propia de sharp, que se suma a la de aquí.
sharp.cache(false);

export class Saturado extends Error {}

const consultas = new Map<string, { hasta: number; origen: Promise<Origen | null> }>();
const copias = new Map<string, { hasta: number; bytes: Buffer<ArrayBuffer> }>();
const enMarcha = new Map<string, Promise<Buffer<ArrayBuffer>>>();
let memoria = 0;

const resumen = (dato: string | Buffer) => createHash("sha256").update(dato).digest("hex").slice(0, 32);

async function lee(res: Response) {
  const lector = res.body?.getReader();
  const trozos: Uint8Array[] = [];
  let peso = 0;
  while (lector) {
    const { done, value } = await lector.read();
    if (done) break;
    peso += value.length;
    if (peso > PESO_MAXIMO_DEL_ORIGINAL) {
      await lector.cancel();
      throw new Error("La foto pesa demasiado");
    }
    trozos.push(value);
  }
  return Buffer.concat(trozos);
}

/** Pregunta al CRM qué fichero hay ahora en esa posición. `null`: ninguno, o ya no es público. */
async function preguntaAlCrm(id: string, n: number): Promise<Origen | null> {
  const url = new URL(RUTA_DE_FOTO_DEL_CRM, crmOrigin());
  url.searchParams.set("id", id);
  url.searchParams.set("n", String(n));
  const res = await fetch(url, { cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(10_000) });
  const destino = res.headers.get("location");
  if (res.status >= 300 && res.status < 400 && destino) {
    // El CRM manda a un enlace firmado que cambia cada vez; el fichero es la parte fija.
    const fichero = new URL(destino, url);
    return { huella: resumen(fichero.origin + fichero.pathname), url: fichero.toString() };
  }
  if (res.ok) {
    return { huella: resumen(await lee(res)), url: url.toString(), directa: true };
  }
  await res.body?.cancel();
  if (res.status === 404) return null;
  throw new Error(`El CRM respondió ${res.status} a una foto`);
}

function origenDe(id: string, n: number) {
  const clave = `${id}|${n}`;
  const ahora = Date.now();
  const previa = consultas.get(clave);
  if (previa && previa.hasta > ahora) return previa.origen;
  if (consultas.size > 2000) {
    for (const [k, v] of consultas) if (v.hasta <= ahora) consultas.delete(k);
    if (consultas.size > 2000) consultas.clear();
  }
  const origen = turnoDePregunta(() => preguntaAlCrm(id, n));
  const consulta = { hasta: ahora + VIGENCIA_DE_LA_CONSULTA, origen };
  consultas.set(clave, consulta);
  origen.then(
    (o) => { if (!o) consulta.hasta = Date.now() + VIGENCIA_DEL_NO_HAY; },
    () => { if (consultas.get(clave) === consulta) consultas.delete(clave); },
  );
  return origen;
}

// Limita cuántas tareas van a la vez. Con la cola llena o tras esperar demasiado se rinde
// (`Saturado`), y el navegador prueba con la foto original en vez de dejar el hueco vacío.
function turnos(aLaVez: number) {
  let ocupados = 0;
  const cola: Array<() => void> = [];
  return async <T>(tarea: () => Promise<T>): Promise<T> => {
    if (ocupados < aLaVez) ocupados += 1;
    else {
      if (cola.length >= COLA_MAXIMA) throw new Saturado("Demasiadas fotos a la vez");
      await new Promise<void>((sigue, falla) => {
        const pasa = () => { clearTimeout(reloj); sigue(); };
        const reloj = setTimeout(() => {
          cola.splice(cola.indexOf(pasa), 1);
          falla(new Saturado("La foto ha esperado demasiado"));
        }, ESPERA_MAXIMA);
        cola.push(pasa);
      });
    }
    try {
      return await tarea();
    } finally {
      const siguiente = cola.shift();
      if (siguiente) siguiente();
      else ocupados -= 1;
    }
  };
}

// Bajar es esperar a la red; encoger ocupa el procesador y mucha memoria (una foto de móvil
// abierta son unos 40 MB o más): de una en una, y pocos originales esperando.
const turnoDePregunta = turnos(10);
const turnoDeFoto = turnos(3);
const turnoDeProcesador = turnos(1);

async function original(origen: Origen) {
  const res = await fetch(origen.url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!res.ok) {
    await res.body?.cancel();
    throw new Error(`El almacén de fotos respondió ${res.status}`);
  }
  const bytes = await lee(res);
  // Servida por el propio CRM, la dirección es la posición: puede haber cambiado ya.
  if (origen.directa && resumen(bytes) !== origen.huella) throw new Error("La foto ha cambiado mientras se leía");
  return bytes;
}

function encoge(origen: Origen, ancho: number, formato: Formato) {
  return turnoDeFoto(async () => {
    const bytes = await original(origen);
    return turnoDeProcesador(async () => Buffer.from(
      await sharp(bytes, { limitInputPixels: 50_000_000 })
        .rotate()
        .resize({ width: ancho, withoutEnlargement: true })
        .toFormat(formato, { quality: 75 })
        .toBuffer(),
    ));
  });
}

function guarda(clave: string, bytes: Buffer<ArrayBuffer>) {
  quita(clave);
  copias.set(clave, { hasta: Date.now() + VIGENCIA_DE_LA_COPIA, bytes });
  memoria += bytes.length;
  // El mapa va por orden de uso: la primera es la que hace más que nadie pide.
  for (const vieja of copias.keys()) {
    if (memoria <= MEMORIA_MAXIMA) break;
    quita(vieja);
  }
}

function quita(clave: string) {
  const copia = copias.get(clave);
  if (!copia) return;
  copias.delete(clave);
  memoria -= copia.bytes.length;
}

/** La foto `n` del anuncio con ese ancho, o `null` si el CRM ya no la publica. */
export async function fotoDelAnuncio(id: string, n: number, ancho: number, formato: Formato = "webp"): Promise<FotoLista | null> {
  const origen = await origenDe(id, n);
  if (!origen) return null;
  const clave = `${origen.huella}-${ancho}-${formato}`;
  const copia = copias.get(clave);
  if (copia && copia.hasta > Date.now()) {
    copias.delete(clave);
    copias.set(clave, copia);
    return { bytes: copia.bytes, etiqueta: `"${clave}"` };
  }
  let tarea = enMarcha.get(clave);
  if (!tarea) {
    tarea = encoge(origen, ancho, formato).then((bytes) => { guarda(clave, bytes); return bytes; });
    enMarcha.set(clave, tarea);
    const termina = () => { enMarcha.delete(clave); };
    tarea.then(termina, termina);
  }
  return { bytes: await tarea, etiqueta: `"${clave}"` };
}
