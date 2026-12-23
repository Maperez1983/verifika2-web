import type { Metadata } from "next";
import Link from "next/link";
import PublicHeader from "@/components/site/PublicHeader";
import PublicFooter from "@/components/site/PublicFooter";

// El portal del propietario es uno solo: el «Mi venta» del CRM de la agencia. No se entra
// con usuario y contraseña desde aquí; la agencia envía a cada propietario su enlace
// personal. Esta página lo explica y lleva a pedirlo desde la ficha del inmueble.
export const metadata: Metadata = {
  title: "Acceso de propietarios",
  description:
    "Cómo entrar en tu portal de propietario: tu agencia te envía un enlace personal para seguir la venta de tu inmueble.",
};

const loQueVes = [
  ["En qué punto va", "Las fases de la venta y lo que ha pasado hasta hoy."],
  ["Interés y visitas", "Cómo va el interés, tus próximas citas y qué dicen las visitas."],
  ["Tu anuncio", "Las fotos y el anuncio tal y como se publican."],
  ["Ofertas", "Las ofertas que llegan, para que las veas y respondas."],
  ["Documentos y firmas", "La documentación del inmueble y lo que tienes pendiente de firmar."],
  ["Tu asesor", "Mensajes directos con la persona que lleva tu inmueble."],
];

export default function OwnerAccessPage() {
  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)] text-[color:var(--foreground)]">
      <PublicHeader current="owners" showBack backHref="/propietarios" backLabel="Propietarios" />

      <main className="flex-1">
        <section className="border-b border-[#d8e0ea] bg-[#0B1D33] text-white">
          <div className="mx-auto w-full max-w-4xl px-6 py-12">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">
              Área propietario
            </p>
            <h1 className="pt-4 text-3xl font-semibold leading-tight tracking-tight md:text-4xl">
              Tu portal de propietario lo abre tu agencia
            </h1>
            <p className="pt-4 max-w-2xl text-sm leading-7 text-white/72 md:text-base">
              No hace falta crear una cuenta. Cuando tu agencia publica tu inmueble, te envía un enlace
              personal por WhatsApp, SMS o email. Con ese enlace entras a seguir la venta, sin contraseñas.
            </p>
          </div>
        </section>

        <section className="mx-auto grid w-full max-w-4xl gap-6 px-6 py-10 md:grid-cols-2">
          <div className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
            <p className="text-sm font-semibold">Ya tengo mi enlace</p>
            <p className="pt-2 text-sm leading-6 text-slate-600">
              Ábrelo desde el mensaje que te envió tu agencia. Si te pide confirmar que eres tú, te
              llegará un código al mismo teléfono.
            </p>
            <p className="pt-2 text-sm leading-6 text-slate-600">
              ¿Lo has perdido o ha caducado? Pide uno nuevo con el botón de la derecha.
            </p>
          </div>

          <div className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
            <p className="text-sm font-semibold">Aún no lo tengo</p>
            <p className="pt-2 text-sm leading-6 text-slate-600">
              Busca tu inmueble y, en su ficha, pulsa <strong>«Soy el propietario: pedir mi acceso»</strong>. Tu agencia comprueba
              que eres el propietario y te envía el enlace al contacto que tiene en tu ficha.
            </p>
            <Link
              href="/inmuebles"
              className="mt-4 inline-flex h-11 w-full items-center justify-center rounded-full bg-[#0B1D33] px-5 text-sm font-semibold text-white hover:bg-[#0F2742]"
            >
              Buscar mi inmueble
            </Link>
            <p className="pt-3 text-xs leading-5 text-slate-500">
              Si tu inmueble no está publicado, pide el acceso directamente a tu agencia.
            </p>
          </div>
        </section>

        <section className="mx-auto w-full max-w-4xl px-6 pb-12">
          <div className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
            <p className="text-sm font-semibold">Qué ves en tu portal</p>
            <div className="pt-4 grid gap-3 sm:grid-cols-2">
              {loQueVes.map(([titulo, texto]) => (
                <div key={titulo} className="rounded-2xl bg-[color:var(--surface-2)] px-4 py-3">
                  <p className="text-sm font-semibold">{titulo}</p>
                  <p className="pt-1 text-xs leading-5 text-slate-600">{texto}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>
      <PublicFooter />
    </div>
  );
}
