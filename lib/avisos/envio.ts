import { fetchPortalListings } from "@/lib/crmPortal";
import { leadHubFetch } from "@/lib/leadHub";
import { enviaNovedades, hayCorreo, type Bloque } from "@/lib/avisos/correo";
import { novedadesDe, type Tipo, type Visto } from "@/lib/avisos/criterio";
import { aTarjeta } from "@/lib/portal/tarjeta";

type Persona = {
  id: string; email: string; token: string; version: number; last_sent_at: string | null;
  alerts: Array<{ id: string; kind: Tipo; criteria: string; label: string; seen: Visto }>;
};

const numero = (valor: string | undefined, defecto: number) => (valor?.trim() && Number.isFinite(Number(valor)) ? Number(valor) : defecto);

export async function alHub(ruta: string, cuerpo: unknown) {
  // El lead-hub puede estar dormido y tarda en despertar.
  return leadHubFetch(ruta, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(cuerpo),
    signal: AbortSignal.timeout(90_000),
  });
}

async function apunta(p: Persona, version: number, seen: Record<string, Visto>, sent: boolean) {
  const res = await alHub("/v1/alerts/claim", { person_id: p.id, version, seen, sent, last_sent_at: p.last_sent_at });
  if (!res.ok) throw new Error(`hub_${res.status}`);
  return ((await res.json()) as { ok?: boolean }).ok === true;
}

/** Mira qué ha cambiado y escribe a quien toca. Devuelve recuentos, nunca correos. */
export async function repasaAvisos() {
  // El listado sin galería va directo al CRM, sin la copia de un minuto.
  const todos = (await fetchPortalListings({ limit: 300 })).map(aTarjeta);
  // Vacío es que el CRM no contesta: no hay nada que comparar.
  if (!todos.length) return { personas: 0, enviados: 0, fallidos: 0 };

  const res = await alHub("/v1/alerts/due", { wait_hours: numero(process.env.AVISOS_ESPERA_HORAS, 20) });
  if (!res.ok) throw new Error(`hub_${res.status}`);
  const { people = [] } = (await res.json()) as { people?: Persona[] };
  let enviados = 0;
  let fallidos = 0;

  for (const p of people) {
    const bloques: Bloque[] = [];
    const antes: Record<string, Visto> = {};
    const despues: Record<string, Visto> = {};
    const contadas = new Set<string>();
    for (const a of p.alerts) {
      const { novedades, visto } = novedadesDe(a, todos);
      if (JSON.stringify(visto) !== JSON.stringify(a.seen)) {
        antes[a.id] = a.seen;
        despues[a.id] = visto;
      }
      // Una casa que encaja en dos avisos se cuenta una vez.
      const sueltas = novedades.filter((n) => !contadas.has(`${n.t.id}|${n.antes > 0}`));
      sueltas.forEach((n) => contadas.add(`${n.t.id}|${n.antes > 0}`));
      if (sueltas.length) bloques.push({ titulo: a.kind === "busqueda" ? `Para tu búsqueda: ${a.label}` : "Han bajado de precio", novedades: sueltas });
    }
    if (!Object.keys(despues).length) continue;
    try {
      // Se apunta antes de enviar: si el proceso se corta, mejor un aviso menos que dos iguales.
      if (!(await apunta(p, p.version, despues, bloques.length > 0)) || !bloques.length) continue;
      try {
        await enviaNovedades({ email: p.email, token: p.token, bloques });
        enviados += 1;
      } catch (error) {
        await apunta(p, p.version + 1, antes, false);
        throw error;
      }
    } catch (error) {
      fallidos += 1;
      // El mensaje de un servidor de correo suele llevar la dirección: solo el código.
      console.error("[avisos] envío fallido", (error as { code?: string })?.code || (error as Error)?.name || "error");
    }
  }
  return { personas: people.length, enviados, fallidos };
}

const horaDeMadrid = () => Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Europe/Madrid" }).format(new Date()));

/** Arranca con el servidor (`instrumentation.ts`): cada hora, de 9 a 21. */
export function programaAvisos() {
  if (!hayCorreo()) return;
  const cada = numero(process.env.AVISOS_CADA_MS, 60 * 60_000);
  const [desde, hasta] = (process.env.AVISOS_HORARIO || "9-21").split("-").map(Number);
  let ocupado = false;
  setInterval(async () => {
    const hora = horaDeMadrid();
    if (ocupado || hora < desde || hora >= hasta) return;
    ocupado = true;
    try {
      const r = await repasaAvisos();
      if (r.enviados || r.fallidos) console.log(`[avisos] personas=${r.personas} enviados=${r.enviados} fallidos=${r.fallidos}`);
    } catch (error) {
      console.error("[avisos] repaso fallido", (error as Error)?.name || "error");
    } finally {
      ocupado = false;
    }
  }, cada).unref();
}
