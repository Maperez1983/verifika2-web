import type { Metadata } from "next";
import { PublicarForm } from "@/components/publicar/PublicarForm";
import Link from "next/link";
import PublicHeader from "@/components/site/PublicHeader";
import PublicFooter from "@/components/site/PublicFooter";

export const metadata: Metadata = {
  title: "Portal inmobiliario",
  description:
    "Publica tu inmueble en Verifika2: el anuncio enseña qué está comprobado y qué falta. Para particulares e inmobiliarias.",
};

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const normalize = (value: unknown) => String(value ?? "").trim();

const links = {
  home: "/",
  portal: "/inmuebles",
  verification: "/verificacion",
  certification: "/certificacion",
  buyers: "/compradores",
  owners: "/propietarios",
  pros: "/profesionales",
};

const productOptions = [
  {
    title: "Publicación con comprobaciones",
    desc: "Para propietarios que quieren anunciar enseñando qué papeles constan y cuáles faltan, y seguir la venta.",
    points: ["Formulario de entrada", "Encargo firmado", "Anuncio en portal", "Portal propietario"],
  },
  {
    title: "CRM inmobiliario",
    desc: "Para agencias que publican su cartera, reciben las solicitudes de los compradores y lo gestionan todo desde su CRM.",
    points: ["Cartera", "Solicitudes", "Agenda", "Compradores"],
  },
  {
    title: "Dossier Verifika2",
    desc: "Para inmuebles donde el dossier documental es una ventaja comercial clave.",
    points: ["Titularidad", "Registro", "Cargas", "Documentos disponibles"],
  },
];

// Lo que ve quien la envía, no el código interno («missing_contact»).
const MENSAJE_DE_ERROR: Record<string, string> = {
  invalid_form: "El formulario ha llegado incompleto. Vuelve a intentarlo.",
  missing_contact: "Déjanos un teléfono o un email para poder contactarte.",
  missing_consent: "Marca la casilla de consentimiento para que podamos registrar tu solicitud.",
  privacy_outdated: "Hemos actualizado la política de privacidad. Revísala, vuelve a rellenar el formulario y acepta la versión nueva.",
  hub_failed: "Ahora mismo no podemos registrar la solicitud. Inténtalo en unos minutos o llámanos.",
  hub_not_configured: "Ahora mismo no podemos registrar la solicitud. Inténtalo en unos minutos o llámanos.",
};

export default async function PublishPage({ searchParams }: PageProps) {
  const params = (await searchParams) || {};
  const sent = normalize(params.sent) === "1";
  const error = normalize(params.error);

  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)] text-[color:var(--foreground)]">
      <PublicHeader showBack backHref={links.home} backLabel="Inicio" />

      <main className="flex-1">
        <section className="border-b border-[#d8e0ea] bg-[#0B1D33] text-white">
          <div className="mx-auto grid w-full max-w-6xl gap-8 px-6 py-12 lg:grid-cols-[0.95fr_1.05fr] lg:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">
                Comprobaciones a la vista
              </p>
              <h1 className="pt-4 max-w-3xl text-4xl font-semibold leading-tight tracking-tight md:text-5xl">
                Publicar no es subir un anuncio. Es presentar un inmueble con confianza.
              </h1>
              <p className="pt-5 max-w-2xl text-sm leading-7 text-white/72 md:text-base">
                En Verifika2 cada inmueble se publica con lo que consta comprobado a la vista, y lo que falta también.
                El resultado es un portal más serio para compradores, propietarios e inmobiliarias.
              </p>
              <div className="pt-7 flex flex-col gap-3 sm:flex-row">
              <Link
                href={links.portal}
                className="inline-flex h-12 items-center justify-center rounded-full bg-[#F2C14E] px-6 text-sm font-semibold text-[#0B1D33] hover:bg-[#ffd56f]"
              >
                Ver inmuebles
              </Link>
              <Link
                href={links.pros}
                className="inline-flex h-12 items-center justify-center rounded-full border border-white/20 bg-white/10 px-6 text-sm font-semibold text-white hover:bg-white/16"
              >
                Solución profesional
              </Link>
              </div>
              <p className="pt-3 text-xs leading-5 text-white/56">
                Publicamos con el encargo firmado por la propiedad; si en algún caso falta, el anuncio lo dice. Cada contacto queda registrado desde el primer momento.
              </p>
            </div>
            <div className="rounded-[28px] border border-white/15 bg-white/10 p-4 shadow-[0_28px_90px_rgba(0,0,0,0.28)]">
              <div className="rounded-[22px] bg-white p-5 text-[#0B1D33]">
                <p className="text-sm font-semibold">Flujo de publicación</p>
                <div className="mt-4 grid gap-3">
                  <ProofStep index="01" title="Captación en CRM" desc="Datos, fotos, propietario y operación." />
                  <ProofStep index="02" title="Documentación" desc="Nota simple y cargas que apunta la agencia." />
                  <ProofStep index="03" title="Publicación trazable" desc="Solicitudes de compradores, visitas e informes, todo enlazado." />
                </div>
              </div>
            </div>
          </div>
        </section>

        <div className="mx-auto grid w-full max-w-6xl gap-6 px-6 py-12 lg:grid-cols-3">
          <section className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm lg:col-span-2">
            <p className="text-sm font-semibold tracking-tight">
              Flujo de publicación (recomendado)
            </p>
            <ol className="pt-4 space-y-3 text-sm leading-6 text-slate-700">
              <li className="rounded-2xl bg-[color:var(--surface-2)] px-4 py-3">
                <span className="font-semibold">1.</span> Crea el inmueble en el
                CRM (datos mínimos + fotos).
              </li>
              <li className="rounded-2xl bg-[color:var(--surface-2)] px-4 py-3">
                <span className="font-semibold">2.</span> Sube documentación
                necesaria (según tipología/operación).
              </li>
              <li className="rounded-2xl bg-[color:var(--surface-2)] px-4 py-3">
                <span className="font-semibold">3.</span> Firma el encargo con la
                propiedad y confirma que el inmueble está disponible.
              </li>
              <li className="rounded-2xl bg-[color:var(--surface-2)] px-4 py-3">
                <span className="font-semibold">4.</span> Publicación en el
                portal: el anuncio enseña qué consta y qué está pendiente.
              </li>
            </ol>

            <div className="pt-8 grid gap-4 md:grid-cols-2">
              <Card
                title="Particulares"
                desc="Déjanos tus datos y te guiamos con el encargo y la documentación."
                ctaLabel="Solicitar publicación"
                ctaHref="#solicitud"
                variant="secondary"
              />
              <Card
                title="Inmobiliarias"
                desc="Gestiona tu cartera, el seguimiento de cada operación y lo que publicas desde tu CRM. El portal solo muestra lo publicado."
                ctaLabel="Ver solución profesional"
                ctaHref={links.pros}
                variant="primary"
              />
            </div>
          </section>

          <aside className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
            <p className="text-sm font-semibold tracking-tight">
              ¿Necesitas más?
            </p>
            <p className="pt-2 text-sm leading-6 text-slate-600">
              Además de las comprobaciones de cada anuncio, puedes pedir el{" "}
              <span className="font-medium">Dossier Verifika2</span>, un informe documental aparte.
              Antes de empezar te decimos el alcance y el precio.
            </p>
            <div className="pt-4 flex flex-col gap-2">
              <Link
                href={links.certification}
                className="inline-flex h-11 items-center justify-center rounded-full bg-[#0B1D33] px-5 text-sm font-medium text-white hover:bg-[#0F2742]"
              >
                Ver el dossier
              </Link>
              <Link
                href={links.verification}
                className="inline-flex h-11 items-center justify-center rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-5 text-sm font-medium hover:bg-[color:var(--surface-2)]"
              >
                Qué comprobamos
              </Link>
            </div>
          </aside>
        </div>

        <section className="border-y border-[color:var(--border)] bg-[color:var(--surface-2)]">
          <div className="mx-auto w-full max-w-6xl px-6 py-12">
            <div className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
              <p className="text-sm font-semibold tracking-tight">Lo que consta y lo que falta</p>
              <p className="pt-2 max-w-3xl text-sm leading-6 text-slate-600">
                Sin disponibilidad confirmada, el inmueble no sale. El encargo firmado también se exige, salvo excepciones
                autorizadas una a una y por un tiempo. Todo lo que esté pendiente, también el encargo, lo dice el anuncio.
              </p>
            </div>
          </div>
        </section>

        <section className="border-b border-[color:var(--border)] bg-[color:var(--surface)]">
          <div className="mx-auto w-full max-w-6xl px-6 py-12">
            <div className="mb-8">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">
                Oferta comercial
              </p>
              <h2 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight md:text-4xl">
                Un mismo flujo comercial, activado según quién gestiona el inmueble.
              </h2>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              {productOptions.map((option) => (
                <ProductOption key={option.title} {...option} />
              ))}
            </div>
          </div>
        </section>

        <div className="mx-auto w-full max-w-6xl px-6 py-12">
          <div id="solicitud" className="scroll-mt-6 rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
            <p className="text-sm font-semibold tracking-tight">
              Solicitar publicación (particular / propietario)
            </p>
            <p className="pt-2 max-w-3xl text-sm leading-6 text-slate-600">
              Deja tus datos y te contactamos para ver qué documentación hace falta para el anuncio.
            </p>

            {sent ? (
              <div className="mt-4 rounded-3xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-900">
                <p className="font-semibold">Solicitud enviada</p>
                <p className="pt-2 leading-6">
                  Hemos registrado tu solicitud. Te pediremos la documentación necesaria para el anuncio.
                </p>
              </div>
            ) : null}

            {error && !sent ? (
              <div className="mt-4 rounded-3xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
                <p className="font-semibold">No se ha podido enviar</p>
                <p className="pt-2 leading-6">{MENSAJE_DE_ERROR[error] || MENSAJE_DE_ERROR.hub_failed}</p>
              </div>
            ) : null}

            {sent ? (
              <p className="pt-4 text-sm">
                <Link href="/publicar#solicitud" className="font-medium underline underline-offset-4">
                  Enviar otra solicitud
                </Link>
              </p>
            ) : (
              <PublicarForm />
            )}
          </div>
        </div>
      </main>
      <PublicFooter />
    </div>
  );
}

function ProofStep({ index, title, desc }: { index: string; title: string; desc: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
      <p className="text-xs font-semibold text-[#9a6b00]">{index}</p>
      <p className="pt-1 text-sm font-semibold tracking-tight">{title}</p>
      <p className="pt-1 text-xs leading-5 text-slate-600">{desc}</p>
    </div>
  );
}

function Card({
  title,
  desc,
  ctaLabel,
  ctaHref,
  variant,
}: {
  title: string;
  desc: string;
  ctaLabel: string;
  ctaHref: string;
  variant: "primary" | "secondary";
}) {
  const isInternal = ctaHref.startsWith("/");
  const base =
    "inline-flex h-11 items-center justify-center rounded-full px-5 text-sm font-medium";
  const cls =
    variant === "primary"
      ? `${base} bg-[#0B1D33] text-white hover:bg-[#0F2742]`
      : `${base} border border-[color:var(--border)] bg-[color:var(--surface)] hover:bg-[color:var(--surface-2)]`;

  return (
    <div className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface-2)] p-6">
      <p className="text-sm font-semibold tracking-tight">{title}</p>
      <p className="pt-2 text-sm leading-6 text-slate-600">{desc}</p>
      <div className="pt-5">
        {isInternal ? (
          <Link href={ctaHref} className={cls}>
            {ctaLabel}
          </Link>
        ) : (
          <a href={ctaHref} className={cls}>
            {ctaLabel}
          </a>
        )}
      </div>
    </div>
  );
}

function ProductOption({ title, desc, points }: { title: string; desc: string; points: string[] }) {
  return (
    <div className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
      <p className="text-base font-semibold tracking-tight">{title}</p>
      <p className="mt-3 text-sm leading-6 text-slate-600">{desc}</p>
      <div className="mt-5 grid gap-2">
        {points.map((point) => (
          <span key={point} className="rounded-2xl border border-[#ead7a4] bg-[#fff8e5] px-3 py-2 text-xs font-semibold text-[#5a4300]">
            {point}
          </span>
        ))}
      </div>
    </div>
  );
}
