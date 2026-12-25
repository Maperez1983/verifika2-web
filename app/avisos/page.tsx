import type { Metadata } from "next";
import Link from "next/link";
import PublicFooter from "@/components/site/PublicFooter";
import PublicHeader from "@/components/site/PublicHeader";
import { alHub } from "@/lib/avisos/envio";
import { INMOBILIARIA } from "@/lib/legal";

// La dirección lleva la llave de la persona: ni se indexa ni viaja a otras webs.
export const metadata: Metadata = { title: "Tus avisos", robots: { index: false, follow: false }, referrer: "no-referrer" };

type Datos = { email: string; alerts: Array<{ id: string; kind: string; criteria: string; label: string; status: string; agency_contact?: boolean }> };

const HECHO: Record<string, string> = {
  confirmado: "Aviso activado. Te escribiremos cuando haya algo nuevo, como mucho una vez al día.",
  quitado: "Aviso quitado.",
  sin_contacto: `Hecho. Hemos retirado tu permiso y tu correo ya no sale en la lista de ${INMOBILIARIA}. Tus avisos siguen activos.`,
  baja: "Hecho. Hemos borrado tus avisos y tu correo.",
  caducado: "Ese enlace ya no vale. Pide el aviso otra vez desde el portal.",
  error: "Ahora mismo no podemos hacerlo. Vuelve a intentarlo en unos minutos.",
};

const oscuro = "inline-flex h-12 items-center justify-center rounded-full bg-[#0B1D33] px-6 font-semibold text-white";

export default async function AvisosPage({ searchParams }: { searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const p = (await searchParams) || {};
  const uno = (clave: string) => String((Array.isArray(p[clave]) ? p[clave]?.[0] : p[clave]) ?? "");
  const t = uno("t");
  const hecho = uno("hecho");
  const res = t ? await alHub("/v1/alerts/list", { token: t }).catch(() => null) : null;
  const datos = res?.ok ? ((await res.json()) as Datos) : null;
  const sinRespuesta = Boolean(t) && !datos && res?.status !== 404;
  const porConfirmar = datos?.alerts.find((a) => a.id === uno("confirma") && a.status === "pending");
  const activos = datos?.alerts.filter((a) => a.status === "active") || [];

  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)] text-[color:var(--foreground)]">
      <PublicHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-5 pb-16 pt-8">
        <h1 className="text-3xl font-semibold tracking-tight">Tus avisos</h1>
        {HECHO[hecho] ? <p role="status" className="mt-5 rounded-2xl bg-[#fdf3d7] p-5 font-medium">{HECHO[hecho]}</p> : null}

        {porConfirmar ? (
          <form method="post" action="/api/avisos/confirmar" className="mt-6 rounded-2xl border border-[color:var(--border)] bg-white p-5">
            <input type="hidden" name="t" value={t} />
            <input type="hidden" name="id" value={porConfirmar.id} />
            <p className="text-slate-600">Vas a activar este aviso:</p>
            <p className="pt-1 text-lg font-semibold">{porConfirmar.label}</p>
            <label className="mt-4 flex items-start gap-3 text-sm leading-6">
              <input type="checkbox" name="agencia" value="1" className="mt-0.5 h-5 w-5 shrink-0" />
              <span>Opcional: acepto que Verifika2 dé mi correo y lo que busco a la inmobiliaria {INMOBILIARIA} para que me ayude a encontrar casa. Más información en la <Link href="/privacidad" target="_blank" className="underline underline-offset-2">política de privacidad</Link>.</span>
            </label>
            <button type="submit" className={`mt-5 w-full sm:w-auto ${oscuro}`}>Confirmar mi aviso</button>
          </form>
        ) : null}

        {activos.length ? (
          <section className="pt-8">
            <h2 className="text-lg font-semibold">Activos</h2>
            <p className="pt-1 text-sm text-slate-600">Te escribimos a <span className="break-all font-medium">{datos!.email}</span>. Cada aviso dura un año.</p>
            <ul className="mt-3 divide-y divide-[color:var(--border)] rounded-2xl border border-[color:var(--border)] bg-white px-4">
              {activos.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 text-sm font-medium">
                    {a.kind === "busqueda" ? <Link href={`/inmuebles${a.criteria ? `?${a.criteria}` : ""}`} className="inline-flex min-h-11 items-center underline underline-offset-4">{a.label}</Link> : a.label}
                  </span>
                  <form method="post" action="/api/avisos/baja">
                    <input type="hidden" name="t" value={t} />
                    <input type="hidden" name="id" value={a.id} />
                    <button type="submit" aria-label={`Quitar el aviso ${a.label}`} className="h-11 px-2 text-sm font-semibold underline underline-offset-4">Quitar</button>
                  </form>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {activos.some((a) => a.agency_contact) ? (
          <form method="post" action="/api/avisos/contacto" className="pt-6">
            <input type="hidden" name="t" value={t} />
            <p className="text-sm text-slate-700">Has aceptado que la inmobiliaria {INMOBILIARIA} también te escriba para ayudarte a encontrar casa.</p>
            <button type="submit" className="min-h-11 text-left text-sm font-semibold underline underline-offset-4">Que solo me lleguen los avisos</button>
          </form>
        ) : null}

        {datos?.alerts.length ? (
          <form method="post" action="/api/avisos/baja" className="pt-6">
            <input type="hidden" name="t" value={t} />
            <button type="submit" className="inline-flex min-h-12 items-center rounded-full border border-slate-400 px-6 py-2 font-semibold">Quitar todo y borrar mi correo</button>
          </form>
        ) : null}

        {sinRespuesta && !hecho ? <p className="mt-5 rounded-2xl bg-[#fdf3d7] p-5">Ahora mismo no podemos enseñarte tus avisos. Vuelve a intentarlo en unos minutos.</p> : null}
        {!datos?.alerts.length && !sinRespuesta ? (
          <div className="pt-6">
            {hecho ? null : <p className="text-slate-700">{t ? "No hay ningún aviso con este enlace. Puede que lo hayas quitado o que haya caducado." : "Para ver o quitar tus avisos, abre el enlace que va al final de cualquiera de nuestros correos."}</p>}
            <Link href="/inmuebles" className={`mt-6 ${oscuro}`}>Ver inmuebles</Link>
          </div>
        ) : null}
      </main>
      <PublicFooter />
    </div>
  );
}
