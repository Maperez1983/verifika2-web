import type { Metadata } from "next";
import Link from "next/link";
import { hayCorreo } from "@/lib/avisos/correo";
import { leadHubFetch } from "@/lib/leadHub";
import { TITULAR } from "@/lib/legal";

export const metadata: Metadata = { title: "Avisos · Admin", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Resumen = {
  avisos: number; personas: number;
  demanda: Array<{ kind: string; label: string; personas: number }>;
  contactos: Array<{ email: string; kind: string; label: string; confirmed_at: string }>;
};

export default async function AdminAvisosPage() {
  const res = await leadHubFetch("/v1/alerts/summary", { signal: AbortSignal.timeout(90_000) }).catch(() => null);
  const r = res?.ok ? ((await res.json()) as Resumen) : null;
  const caja = "mt-6 rounded-2xl border border-[#d8e0ea] bg-white p-6";
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <Link href="/admin" className="text-sm font-medium underline underline-offset-4">Volver al panel</Link>
      <h1 className="pt-4 text-3xl font-semibold tracking-tight">Avisos por correo</h1>
      {hayCorreo() ? null : <p className="mt-6 rounded-2xl bg-amber-50 p-5 text-amber-900">Los avisos están apagados: falta configurar el servidor de correo del portal en Render (SMTP_HOST y AVISOS_FROM).</p>}
      {r ? (
        <>
          <p className="pt-2 text-slate-600">{r.personas} {r.personas === 1 ? "persona" : "personas"} con {r.avisos} {r.avisos === 1 ? "aviso activo" : "avisos activos"}.</p>
          <section className={caja}>
            <h2 className="text-lg font-semibold">Qué busca la gente</h2>
            {r.demanda.length ? (
              <ul className="pt-3 text-sm">{r.demanda.map((d) => <li key={`${d.kind}${d.label}`} className="flex justify-between gap-3 border-b border-[#eef2f6] py-2"><span>{d.label}</span><span className="tabular-nums">{d.personas}</span></li>)}</ul>
            ) : <p className="pt-2 text-sm text-slate-600">Todavía no hay avisos activos.</p>}
          </section>
          <section className={caja}>
            <h2 className="text-lg font-semibold">Puedes escribirles</h2>
            <p className="pt-1 text-sm text-slate-600">Solo aparecen quienes han aceptado que {TITULAR.razonSocial} les escriba para ayudarles a encontrar casa. No uses su correo para otra cosa ni lo pases a otra agencia.</p>
            {r.contactos.length ? (
              <ul className="pt-3 text-sm">{r.contactos.map((c, i) => <li key={i} className="border-b border-[#eef2f6] py-2"><span className="block break-all font-medium">{c.email}</span><span className="text-slate-600">{c.label} · desde el {new Date(c.confirmed_at).toLocaleDateString("es-ES", { timeZone: "Europe/Madrid" })}</span></li>)}</ul>
            ) : <p className="pt-3 text-sm">Nadie por ahora.</p>}
          </section>
        </>
      ) : <p className="pt-4 text-slate-600">El servicio de avisos no responde. Vuelve a intentarlo en un minuto.</p>}
    </main>
  );
}
