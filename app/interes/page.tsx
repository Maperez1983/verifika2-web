import type { Metadata } from "next";
import { FormularioConAviso } from "@/components/site/FormularioConAviso";
import { randomUUID } from "node:crypto";
import Link from "next/link";
import { cookies } from "next/headers";
import { fetchPortalContactNotice, fetchPortalListing } from "@/lib/crmPortal";
import { TITULAR } from "@/lib/legal";
import PublicFooter from "@/components/site/PublicFooter";
import PublicHeader from "@/components/site/PublicHeader";

export const metadata: Metadata = {
  title: "Solicitar información o visita",
  description:
    "Solicita información o visita sobre un inmueble. Tu solicitud queda registrada.",
};

type PageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
};

const normalize = (value: unknown) => String(value ?? "").trim();
const sanitizeNextPath = (value: unknown, fallback: string) => {
  const next = normalize(value);
  if (!next) return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//")) return fallback;
  if (next.includes("\\")) return fallback;
  return next;
};

export default async function InterestPage({ searchParams }: PageProps) {
  const params = (await searchParams) || {};
  const listingId = normalize(params.listing);
  const tipo = normalize(params.tipo) || "info";
  const motivo = normalize(params.motivo) || tipo;
  const sent = normalize(params.sent) === "1";
  const error = normalize(params.error);
  // El código llega en una cookie de un solo vistazo, no en la URL (ver /api/interes).
  const buyerCode = sent ? normalize((await cookies()).get("v2_buyer_code_flash")?.value) : "";
  const next = sanitizeNextPath(params.next, "/inmuebles");
  const eventId = randomUUID();
  const isDossierRequest = ["dossier_basico", "dossier_completo"].includes(motivo);
  // «¿Eres el propietario?» desde la ficha: llega a la agencia como petición de acceso
  // a su portal de venta, no como comprador.
  const isOwnerAccess = motivo === "acceso_propietario";
  const listing = listingId
    ? await fetchPortalListing(listingId).catch(() => null)
    : undefined;
  const privacyNotice = listingId
    ? await fetchPortalContactNotice(listingId).catch(() => null)
    : null;

  const title = isOwnerAccess
    ? "Pide acceso a tu portal de propietario"
    : tipo === "visita"
      ? "Pedir visita"
      : tipo === "contacto"
        ? "Contactar"
        : motivo === "dossier_basico"
          ? "Solicitar verificación básica"
          : motivo === "dossier_completo"
            ? "Solicitar dossier completo"
        : motivo === "documentacion"
          ? "Pedir documentación"
          : motivo === "oferta"
            ? "Hacer oferta"
            : motivo === "duda"
              ? "Resolver una duda"
        : "Solicitar información";

  return (
    <div className="flex flex-1 flex-col bg-[color:var(--background)] text-[color:var(--foreground)]">
      <PublicHeader showBack backHref={listing ? `/inmuebles/${listing.id}` : "/inmuebles"} backLabel={listing ? "Ficha" : "Inmuebles"} />

      <header className="border-b border-[#d8e0ea] bg-[#0B1D33] text-white">
        <div className="mx-auto grid w-full max-w-6xl gap-8 px-6 py-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-end">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/60">
              Verifika2
            </p>
            <h1 className="pt-3 max-w-2xl text-3xl font-semibold tracking-tight md:text-4xl">
              {sent ? (isOwnerAccess ? "Petición enviada a tu agencia" : "Solicitud registrada con trazabilidad") : title}
            </h1>
            <p className="pt-3 max-w-2xl text-sm leading-6 text-white/72">
              {isOwnerAccess
                ? sent
                  ? "Tu agencia comprobará que eres el propietario y te enviará el enlace de tu portal al teléfono o email que tiene en tu ficha."
                  : "Tu agencia comprueba que eres el propietario y te envía el enlace personal a tu portal, donde sigues visitas, documentos, firmas y ofertas."
                : sent
                ? "La solicitud queda conectada al inmueble, al contacto y al flujo comercial para que no se pierda el contexto."
                : "Completa tus datos y el equipo recibirá la solicitud con el contexto del inmueble, motivo y preferencia de contacto."}
            </p>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <HeaderStep index="01" title="Solicitud" />
            <HeaderStep index="02" title="La agencia" />
            <HeaderStep index="03" title="Seguimiento" />
          </div>
        </div>
      </header>

      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-6 px-6 py-12 lg:grid-cols-12">
        <section className="lg:col-span-7">
        <div className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
          {sent ? (
            <>
              <p className="text-sm font-semibold tracking-tight">
                Qué pasa ahora
              </p>
              <ol className="pt-4 space-y-3 text-sm leading-6 text-slate-700">
                <li className="rounded-2xl bg-[color:var(--surface-2)] px-4 py-3">
                  <span className="font-semibold">1.</span>{" "}
                  {isOwnerAccess ? "La agencia recibe tu petición de acceso." : "La inmobiliaria (o el anunciante) recibe el interés."}
                </li>
                <li className="rounded-2xl bg-[color:var(--surface-2)] px-4 py-3">
                  <span className="font-semibold">2.</span>{" "}
                  {isOwnerAccess ? "Comprueba que eres el propietario del inmueble." : "Verifika2 lo registra con trazabilidad (fecha, canal y estado)."}
                </li>
                <li className="rounded-2xl bg-[color:var(--surface-2)] px-4 py-3">
                  <span className="font-semibold">3.</span>{" "}
                  {isOwnerAccess
                    ? "Te envía el enlace a tu portal al contacto que consta en tu ficha."
                    : isDossierRequest
                    ? "El equipo confirma alcance, precio y forma de pago antes de preparar el dossier."
                    : "Puedes seguir consultando la ficha del inmueble."}
                </li>
              </ol>

              {buyerCode && !isOwnerAccess ? (
                <div className="mt-6 rounded-3xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm text-emerald-950">
                  <p className="font-semibold">Área comprador creada</p>
                  <p className="pt-2 leading-6">
                    Código: <span className="font-semibold">{buyerCode}</span>. Entra con tu teléfono/email y este código para seguir solicitudes, visitas y ofertas.
                  </p>
                  <div className="pt-4">
                    <Link
                      href="/comprador"
                      className="inline-flex h-10 items-center justify-center rounded-full bg-[#0B1D33] px-4 text-sm font-semibold text-white hover:bg-[#0F2742]"
                    >
                      Ir a mi área
                    </Link>
                  </div>
                </div>
              ) : null}

              <div className="pt-6 flex flex-col gap-2 sm:flex-row">
                <Link
                  href={next || "/inmuebles"}
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full bg-[#0B1D33] px-5 text-sm font-medium text-white hover:bg-[#0F2742]"
                >
                  Volver
                </Link>
                {listing ? (
                  <Link
                    href={`/inmuebles/${listing.id}`}
                    className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-5 text-sm font-medium hover:bg-[color:var(--surface-2)]"
                  >
                    Volver a la ficha
                  </Link>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <p className="text-sm font-semibold tracking-tight">Datos de contacto</p>
              <p className="pt-2 text-sm leading-6 text-slate-600">
                {tipo === "visita"
                  ? "Indica tus datos y, si quieres, tu disponibilidad."
                  : "Déjanos tus datos y la agencia te responde sobre este inmueble."}
              </p>

              {error ? (
                <div className="mt-5 rounded-3xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-900">
                  <p className="font-semibold">No se ha podido enviar.</p>
                  <p className="pt-2 leading-6">
                    {error === "missing_contact"
                      ? "Falta un email o teléfono."
                      : error === "missing_phone"
                        ? "Para pedir visita necesitamos un teléfono."
                      : error === "missing_consent"
                        ? "Debes aceptar el consentimiento."
                      : error === "privacy_unavailable"
                        ? "La agencia debe completar su perfil legal antes de recibir solicitudes."
                      : error === "crm_failed"
                        ? "Ahora mismo la agencia no puede recibir la solicitud. Inténtalo en unos minutos."
                        : "Error al registrar la solicitud. Inténtalo de nuevo."}
                  </p>
                </div>
              ) : null}

              <FormularioConAviso
                action="/api/interes"
                className="pt-6 grid gap-3"
                recordar={`interes:${listingId}`}
                reglas={[
                  { campos: ["telefono", "email"], mensaje: "Déjanos un teléfono o un email para poder responderte." },
                  {
                    campos: ["telefono"],
                    mensaje: "Para pedir una visita necesitamos un teléfono.",
                    cuando: [
                      { campo: "tipo", valores: ["visita"] },
                      { campo: "motivo", valores: ["visita"] },
                    ],
                  },
                ]}
              >
                <input type="hidden" name="listing" value={listingId} />
                <input type="hidden" name="tipo" value={tipo} />
                <input type="hidden" name="next" value={next} />
                <input type="hidden" name="privacy_version" value={privacyNotice?.version || ""} />
                <input type="hidden" name="event_id" value={eventId} />
                {(["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"] as const).map((key) => (
                  <input key={key} type="hidden" name={key} value={normalize(params[key])} />
                ))}
                <div className="grid gap-2 sm:grid-cols-3">
                  {isOwnerAccess ? (
                    <input type="hidden" name="motivo" value="acceso_propietario" />
                  ) : (
                    <select
                      name="motivo"
                      aria-label="Qué necesitas"
                      defaultValue={motivo}
                      className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                    >
                      <option value="info">Información</option>
                      <option value="documentacion">Documentación</option>
                      <option value="dossier_basico">Verificación básica</option>
                      <option value="dossier_completo">Dossier completo</option>
                      <option value="visita">Visita</option>
                      <option value="oferta">Oferta</option>
                      <option value="duda">Tengo una duda</option>
                    </select>
                  )}
                  <select
                    name="urgencia"
                    aria-label="Cuándo te viene bien que te contesten"
                    defaultValue={normalize(params.urgencia)}
                    className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                  >
                    <option value="">Sin prisa</option>
                    <option value="hoy">Hoy</option>
                    <option value="48h">Próximas 48h</option>
                    <option value="semana">Esta semana</option>
                  </select>
                  <input
                    name="horario"
                    aria-label="Horario en el que te podemos llamar"
                    defaultValue={normalize(params.horario)}
                    placeholder="Mejor hora para llamarte"
                    className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                  />
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    name="nombre"
                    aria-label="Nombre"
                    autoComplete="name"
                    defaultValue={normalize(params.nombre)}
                    placeholder="Nombre"
                    className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                  />
                  <input
                    name="telefono"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    aria-label="Teléfono"
                    defaultValue={normalize(params.telefono)}
                    placeholder="Teléfono"
                    className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                  />
                </div>
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  aria-label="Email (opcional)"
                  defaultValue={normalize(params.email)}
                  placeholder="Email (opcional)"
                  className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                />
                <textarea
                  name="mensaje"
                  aria-label="Mensaje"
                  defaultValue={normalize(params.mensaje)}
                  placeholder={tipo === "visita" ? "Disponibilidad / mensaje" : "Mensaje (opcional)"}
                  className="min-h-[112px] w-full resize-y rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                />
                <p className="text-xs text-slate-600">
                  Para pedir visita necesitamos tu <span className="font-medium">teléfono</span>. Para información basta con teléfono o email.
                </p>

                <label className="flex items-start gap-3 rounded-2xl bg-[color:var(--surface-2)] px-4 py-3 text-sm text-slate-700">
                  <input type="checkbox" name="consent" value="1" className="mt-1" required disabled={!privacyNotice} />
                  <span>
                    {privacyNotice
                      ? "He leído la información de privacidad y solicito que la agencia gestione y responda esta petición."
                      : !listingId
                        ? "Elige primero el inmueble: la solicitud se envía desde su ficha, a la agencia que lo anuncia."
                        : "La agencia debe completar su perfil legal antes de poder recibir solicitudes."}
                  </span>
                </label>

                {privacyNotice ? (
                  <p className="text-xs leading-5 text-slate-600">
                    Verifika2 ({TITULAR.razonSocial}) también guarda tu solicitud para gestionarla y darte acceso a tu área de
                    comprador. Más información en la{" "}
                    <Link href="/privacidad" target="_blank" className="underline underline-offset-2">política de privacidad</Link>.
                  </p>
                ) : null}
                {privacyNotice ? (
                  <details className="rounded-2xl border border-[color:var(--border)] px-4 py-3 text-xs leading-5 text-slate-600">
                    <summary className="cursor-pointer font-semibold text-slate-800">Información sobre privacidad</summary>
                    <div className="pt-3 grid gap-2">
                      {privacyNotice.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                    </div>
                  </details>
                ) : null}

                <button
                  type="submit"
                  disabled={!privacyNotice}
                  className="mt-1 inline-flex h-11 items-center justify-center rounded-full bg-[#0B1D33] px-5 text-sm font-semibold text-white hover:bg-[#0F2742]"
                >
                  Registrar solicitud
                </button>

                <div className="pt-2 text-xs text-slate-600">
                  La solicitud se registra vinculada al inmueble y puede crear tu área comprador.
                </div>
              </FormularioConAviso>

              <div className="pt-6 flex flex-col gap-2 sm:flex-row">
                <Link
                  href="/inmuebles"
                  className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-5 text-sm font-medium hover:bg-[color:var(--surface-2)]"
                >
                  Volver al portal
                </Link>
                {listing ? (
                  <Link
                    href={`/inmuebles/${listing.id}`}
                    className="inline-flex h-11 flex-1 items-center justify-center rounded-full border border-[color:var(--border)] bg-[color:var(--surface)] px-5 text-sm font-medium hover:bg-[color:var(--surface-2)]"
                  >
                    Volver a la ficha
                  </Link>
                ) : null}
              </div>
            </>
          )}
        </div>
        </section>

        <aside className="lg:col-span-5">
          <div className="sticky top-24 grid gap-4">
            <div className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
              <p className="text-sm font-semibold tracking-tight">Resumen de la solicitud</p>
              {listing ? (
                <div className="mt-4 rounded-2xl bg-[color:var(--surface-2)] p-4">
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-500">
                    Inmueble
                  </p>
                  <p className="pt-2 text-base font-semibold tracking-tight">{listing.title}</p>
                  <p className="pt-1 text-sm text-slate-600">{listing.city} · {listing.priceLabel}</p>
                </div>
              ) : null}
              <div className="mt-4 grid gap-2 text-sm text-slate-700">
                <SummaryRow label="Motivo" value={motivoLabel(motivo || tipo)} />
                <SummaryRow label="Registro" value={isOwnerAccess ? "Petición de acceso" : "Solicitud registrada"} />
                <SummaryRow label="Respuesta" value="Equipo comercial" />
              </div>
            </div>

            <div className="rounded-[28px] border border-[color:var(--border)] bg-[color:var(--surface)] p-6 shadow-sm">
              <p className="text-sm font-semibold tracking-tight">Qué ocurre después</p>
              <div className="pt-4 grid gap-3">
                {isOwnerAccess ? (
                  <>
                    <ProcessStep index="01" title="La agencia lo recibe" desc="Llega a su CRM como petición del propietario, no como comprador." />
                    <ProcessStep index="02" title="Comprueba que eres tú" desc="Coteja tus datos con los de la ficha del inmueble." />
                    <ProcessStep index="03" title="Te envía tu enlace" desc="Al teléfono o email de tu ficha, para entrar en tu portal de propietario." />
                  </>
                ) : (
                  <>
                    <ProcessStep index="01" title="Se registra el interés" desc="Queda vinculado al inmueble y al motivo indicado." />
                    <ProcessStep index="02" title="El equipo responde" desc="La inmobiliaria recibe contexto para priorizar la respuesta." />
                    <ProcessStep index="03" title="Puedes hacer seguimiento" desc="Si se genera código, podrás entrar en tu área comprador." />
                  </>
                )}
              </div>
            </div>
          </div>
        </aside>
      </main>
      <PublicFooter />
    </div>
  );
}

function motivoLabel(value: string) {
  if (value === "visita") return "Visita";
  if (value === "documentacion") return "Documentación";
  if (value === "oferta") return "Oferta";
  if (value === "duda") return "Duda";
  if (value === "contacto") return "Contacto";
  if (value === "acceso_propietario") return "Acceso de propietario";
  return "Información";
}

function HeaderStep({ index, title }: { index: string; title: string }) {
  return (
    <div className="rounded-2xl border border-white/15 bg-white/10 px-4 py-3">
      <p className="text-xs font-semibold text-[#F2C14E]">{index}</p>
      <p className="pt-1 text-sm font-semibold">{title}</p>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl bg-[color:var(--surface-2)] px-4 py-3">
      <span className="text-xs font-medium text-slate-600">{label}</span>
      <span className="text-sm font-semibold">{value}</span>
    </div>
  );
}

function ProcessStep({ index, title, desc }: { index: string; title: string; desc: string }) {
  return (
    <div className="rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface-2)] px-4 py-3">
      <p className="text-xs font-semibold text-[#9a6b00]">{index}</p>
      <p className="pt-1 text-sm font-semibold tracking-tight">{title}</p>
      <p className="pt-1 text-xs leading-5 text-slate-600">{desc}</p>
    </div>
  );
}
