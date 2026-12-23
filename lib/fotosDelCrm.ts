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
const VIGENCIA_DE_LA_COPIA = 24 * 60 * 60_000;
const MEMORIA_MAXIMA = 64 * 1024 * 1024;
const PESO_MAXIMO_DEL_ORIGINAL = 25 * 1024 * 1024;

export type FotoLista = { bytes: Buffer<ArrayBuffer>; etiqueta: string };
type Origen = { huella: string; url: string; directa?: boolean; bytes?: Buffer };

const consultas = new Map<string, { hasta: number; origen: Promise<Origen | null> }>();
const copias = new Map<string, { hasta: number; bytes: Buffer<ArrayBuffer> }>();
const enMarcha = new Map<string, Promise<Buffer<ArrayBuffer>>>();
let memoria = 0;

const resumen = (dato: string | Buffer) => createHash("sha256").update(dato).digest("hex").slice(0, 32);

async function lee(res: Response) {
  if (Number(res.headers.get("content-length") || 0) > PESO_MAXIMO_DEL_ORIGINAL) {
    await res.body?.cancel();
    throw new Error("La foto pesa demasiado");
  }
  const bytes = Buffer.from(await res.arrayBuffer());
  if (bytes.length > PESO_MAXIMO_DEL_ORIGINAL) throw new Error("La foto pesa demasiado");
  return bytes;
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
    const bytes = await lee(res);
    return { huella: resumen(bytes), url: url.toString(), directa: true, bytes };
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
  const origen = preguntaAlCrm(id, n);
  consultas.set(clave, { hasta: ahora + VIGENCIA_DE_LA_CONSULTA, origen });
  const olvida = () => { if (consultas.get(clave)?.origen === origen) consultas.delete(clave); };
  origen.then((o) => { if (!o) olvida(); }, olvida);
  return origen;
}

function turnos(aLaVez: number) {
  let ocupados = 0;
  const cola: Array<() => void> = [];
  return async <T>(tarea: () => Promise<T>): Promise<T> => {
    if (ocupados >= aLaVez) await new Promise<void>((sigue) => cola.push(sigue));
    else ocupados += 1;
    try {
      return await tarea();
    } finally {
      const siguiente = cola.shift();
      if (siguiente) siguiente();
      else ocupados -= 1;
    }
  };
}

// Bajar es esperar a la red; encoger ocupa el procesador entero. Cada cosa con su límite,
// para no parar la web ni llenar la memoria de originales.
const turnoDeFoto = turnos(8);
const turnoDeProcesador = turnos(2);

async function original(origen: Origen) {
  if (origen.bytes) return origen.bytes;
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

function encoge(origen: Origen, ancho: number) {
  return turnoDeFoto(async () => {
    const bytes = await original(origen);
    // Con la copia encogida basta: el original no se queda en memoria.
    origen.bytes = undefined;
    return turnoDeProcesador(async () => Buffer.from(
      await sharp(bytes, { limitInputPixels: 80_000_000 })
        .rotate()
        .resize({ width: ancho, withoutEnlargement: true })
        .webp({ quality: 75 })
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
export async function fotoDelAnuncio(id: string, n: number, ancho: number): Promise<FotoLista | null> {
  const origen = await origenDe(id, n);
  if (!origen) return null;
  const clave = `${origen.huella}-${ancho}`;
  const copia = copias.get(clave);
  if (copia && copia.hasta > Date.now()) {
    origen.bytes = undefined;
    copias.delete(clave);
    copias.set(clave, copia);
    return { bytes: copia.bytes, etiqueta: `"${clave}"` };
  }
  let tarea = enMarcha.get(clave);
  if (!tarea) {
    tarea = encoge(origen, ancho).then((bytes) => { guarda(clave, bytes); return bytes; });
    enMarcha.set(clave, tarea);
    const termina = () => { enMarcha.delete(clave); };
    tarea.then(termina, termina);
  }
  return { bytes: await tarea, etiqueta: `"${clave}"` };
}
