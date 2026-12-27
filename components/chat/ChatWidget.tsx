"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { PRIVACIDAD_VERSION, TITULAR } from "@/lib/legal";

type ChatRole = "bot" | "user";
type Persona = "comprador" | "propietario";
type LeadIntent = "info" | "visita" | "oferta" | "contacto";

type ChatMessage = {
  id: string;
  role: ChatRole;
  text: string;
  enlace?: { href: string; texto: string };
};

export type ChatListingContext = {
  id: string;
  title: string;
  city: string;
  operation: "venta" | "alquiler";
  verifiedAt: string;
  certified: boolean;
  priceLabel?: string;
  detailsShort?: string;
};

type Props = {
  listing?: ChatListingContext;
  defaultPersona?: Persona;
  scope?: string;
};

const uid = () => `${Date.now()}_${Math.random().toString(16).slice(2)}`;

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

function readStored(key: string): {
  messages: ChatMessage[] | null;
  persona: Persona | null;
} | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const storedMessages = Array.isArray(parsed?.messages)
      ? (parsed.messages as ChatMessage[])
      : null;
    const storedPersona =
      parsed?.persona === "comprador" || parsed?.persona === "propietario"
        ? (parsed.persona as Persona)
        : null;
    return { messages: storedMessages, persona: storedPersona };
  } catch {
    return null;
  }
}

function intentLabel(intent: LeadIntent) {
  if (intent === "visita") return "Pedir visita";
  if (intent === "oferta") return "Hacer oferta";
  if (intent === "contacto") return "Contacto";
  return "Solicitar información";
}

function botIntro(listing?: ChatListingContext) {
  if (!listing) {
    return "Hola. Soy el asistente de Verifika2. Puedo ayudarte a encontrar inmuebles, pedir visita, consultar verificación o dejar tus datos.";
  }
  return `Hola. Estoy viendo “${listing.title}”. Puedo resolver dudas del anuncio, explicarte la verificación o registrar visita/oferta.`;
}

export default function ChatWidget({ listing, defaultPersona, scope }: Props) {
  const storageScope = scope?.trim() ? scope.trim() : "portal";
  const storageKey = useMemo(
    () => `v2_portal_chat:${storageScope}:${listing?.id || "global"}`,
    [listing?.id, storageScope],
  );
  const defaultMessages = useMemo<ChatMessage[]>(
    () => [{ id: uid(), role: "bot", text: botIntro(listing) }],
    [listing],
  );
  const initialStored = useMemo(() => readStored(storageKey), [storageKey]);

  const [open, setOpen] = useState(false);
  const [persona, setPersona] = useState<Persona>(
    initialStored?.persona ?? defaultPersona ?? "comprador",
  );
  const [messages, setMessages] = useState<ChatMessage[]>(
    initialStored?.messages ?? defaultMessages,
  );
  const [draft, setDraft] = useState("");
  const [leadIntent, setLeadIntent] = useState<LeadIntent | null>(null);
  const [leadName, setLeadName] = useState("");
  const [leadPhone, setLeadPhone] = useState("");
  const [leadEmail, setLeadEmail] = useState("");
  const [leadUrgency, setLeadUrgency] = useState("");
  const [leadSchedule, setLeadSchedule] = useState("");
  const [leadBudget, setLeadBudget] = useState("");
  const [leadNote, setLeadNote] = useState("");
  const [leadConsent, setLeadConsent] = useState(false);
  const [sendingLead, setSendingLead] = useState(false);
  const [leadError, setLeadError] = useState("");

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const errorRef = useRef<HTMLParagraphElement | null>(null);

  // El aviso sale junto al botón; en el móvil podía quedar fuera de la vista.
  useEffect(() => {
    if (leadError) errorRef.current?.scrollIntoView({ block: "center" });
  }, [leadError]);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify({ messages, persona }));
    } catch {}
  }, [messages, persona, storageKey]);

  useEffect(() => {
    if (!open) return;
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  }, [open, messages.length, leadIntent]);

  const push = (role: ChatRole, text: string, enlace?: ChatMessage["enlace"]) => {
    setMessages((prev) => [...prev, { id: uid(), role, text, enlace }]);
  };

  const resetConversation = () => {
    const fresh = [{ id: uid(), role: "bot" as const, text: botIntro(listing) }];
    setMessages(fresh);
    setLeadIntent(null);
    setLeadConsent(false);
    setLeadError("");
    setDraft("");
  };

  const describeListing = () => {
    if (!listing) {
      push(
        "bot",
        "Puedo ayudarte a filtrar por venta, alquiler, tipo de inmueble o ciudad. También puedo registrar tus datos para que el equipo te contacte.",
      );
      return;
    }
    const parts = [
      listing.priceLabel,
      listing.detailsShort,
      listing.city,
      listing.operation === "alquiler" ? "alquiler" : "venta",
    ].filter(Boolean);
    push("bot", `Resumen: ${parts.join(" · ")}.`);
  };

  const answerVerification = () => {
    const base =
      "Cada anuncio enseña qué consta comprobado en la ficha de la agencia y qué está pendiente.";
    if (!listing) {
      push("bot", `${base} En cada ficha verás el estado concreto del inmueble.`);
      return;
    }
    push(
      "bot",
      `${base} ${listing.verifiedAt ? `Está publicado desde el ${listing.verifiedAt}. ` : ""}Lo que consta comprobado figura en «Qué está comprobado y qué falta», en la ficha; el resto de la documentación se confirma bajo solicitud comercial.`,
    );
  };

  const answerCertification = () => {
    if (listing?.certified) {
      push(
        "bot",
        "Este inmueble tiene la documentación certificada: se ha revisado y hay un informe firmado, con su fecha. Si quieres, puedo registrar una solicitud para que te expliquen qué se ha revisado.",
      );
      return;
    }
    push(
      "bot",
      "El Dossier Verifika2 es un informe documental aparte, con alcance y precio acordados antes de empezar. También puedes pedir documentación de un inmueble antes de avanzar.",
    );
  };

  const answerPrice = () => {
    if (!listing?.priceLabel) {
      push(
        "bot",
        "El precio se confirma en la ficha o bajo solicitud. Puedo registrar tus datos para que la agencia que lo publica te indique condiciones.",
      );
      return;
    }
    push(
      "bot",
      `El precio publicado es ${listing.priceLabel}. Puedo registrar una consulta sobre condiciones, disponibilidad, gastos u oferta.`,
    );
  };

  const answerLocation = () => {
    if (!listing) {
      push(
        "bot",
        "En el listado puedes filtrar por ciudad y tipo. En la ficha se muestra la zona pública disponible y la dirección exacta se confirma al gestionar la visita.",
      );
      return;
    }
    push(
      "bot",
      `El inmueble está en ${listing.city}. Por privacidad, la dirección exacta se confirma cuando se gestiona la visita.`,
    );
  };

  const ownerHelp = () => {
    setPersona("propietario");
    setLeadIntent(null);
    push(
      "bot",
      "Como propietario puedes consultar solicitudes recibidas, citas, estado de clientes, documentación y el anuncio publicado desde tu área privada. Si no tienes acceso, deja tus datos y lo gestionan.",
    );
  };

  const ownerStatus = () => {
    setPersona("propietario");
    push(
      "bot",
      "En el área del propietario se ven vistas del anuncio, solicitudes, visitas, ofertas, clientes activos y próximos pasos. En cada inmueble hay pestañas de clientes, agenda y anuncio.",
    );
  };

  const ownerDocs = () => {
    setPersona("propietario");
    push(
      "bot",
      "La agencia comparte contigo los documentos de tu inmueble en tu área privada.",
    );
  };

  const buyerDocs = () => {
    push(
      "bot",
      "En la ficha de cada inmueble, «Qué está comprobado y qué falta» dice qué documentos constan. Si quieres alguno, pídelo desde la ficha o déjame tus datos en «Info».",
    );
  };

  const startLead = (intent: LeadIntent) => {
    // Cada solicitud se acepta por separado.
    setLeadConsent(false);
    setLeadError("");
    setLeadIntent(intent);
    push("user", intentLabel(intent));
    if (intent === "visita") {
      push(
        "bot",
        "Perfecto. Déjame teléfono, disponibilidad y prioridad para coordinar la visita.",
      );
      return;
    }
    if (intent === "oferta") {
      push(
        "bot",
        "Perfecto. Indica importe aproximado, teléfono y cualquier condición relevante para trasladarlo al equipo.",
      );
      return;
    }
    push(
      "bot",
      "Perfecto. Déjame tus datos y qué necesitas saber para que el equipo responda con contexto.",
    );
  };

  const handleQuick = (key: string) => {
    setLeadIntent(null);
    if (key === "resumen") return describeListing();
    if (key === "verificacion") return answerVerification();
    if (key === "certificacion") return answerCertification();
    if (key === "precio") return answerPrice();
    if (key === "ubicacion") return answerLocation();
    if (key === "visita") return startLead("visita");
    if (key === "info") return startLead("info");
    if (key === "oferta") return startLead("oferta");
    if (key === "propietario") return ownerHelp();
    if (key === "estado") return ownerStatus();
    if (key === "docs") return ownerDocs();
    if (key === "documentacion") return buyerDocs();
  };

  const clearLeadFields = () => {
    setLeadName("");
    setLeadPhone("");
    setLeadEmail("");
    setLeadUrgency("");
    setLeadSchedule("");
    setLeadBudget("");
    setLeadNote("");
    setLeadConsent(false);
  };

  const submitLead = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault();
    if (sendingLead || !leadConsent) return;
    setLeadError("");
    const intent = leadIntent || "contacto";
    const safeName = leadName.trim();
    const safePhone = leadPhone.trim();
    const safeEmail = leadEmail.trim();
    const safeUrgency = leadUrgency.trim();
    const safeSchedule = leadSchedule.trim();
    const safeBudget = leadBudget.trim();
    const safeNote = leadNote.trim();
    const contact = safePhone || safeEmail;

    if (!contact) {
      setLeadError("Necesito teléfono o email para registrar la solicitud.");
      return;
    }
    if ((intent === "visita" || intent === "oferta") && !safePhone) {
      setLeadError("Para visita u oferta necesito teléfono para que el equipo pueda priorizar la respuesta.");
      return;
    }

    setSendingLead(true);
    const source =
      typeof window === "undefined"
        ? undefined
        : { path: window.location.pathname, href: window.location.href };
    const note = [
      `Motivo: ${intent}`,
      safeUrgency ? `Prioridad: ${safeUrgency}` : null,
      safeSchedule ? `Horario preferido: ${safeSchedule}` : null,
      safeBudget ? `Presupuesto/oferta: ${safeBudget}` : null,
      safePhone ? `Teléfono: ${safePhone}` : null,
      safeEmail ? `Email: ${safeEmail}` : null,
      safeNote ? `Mensaje: ${safeNote}` : null,
    ]
      .filter(Boolean)
      .join("\n");

    let codigoPorCorreo = false;
    try {
      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          persona,
          intent,
          name: safeName || undefined,
          contact,
          phone: safePhone || undefined,
          email: safeEmail || undefined,
          note,
          listing,
          source,
          consent: leadConsent,
          privacy_version: PRIVACIDAD_VERSION,
        }),
      });
      if (res.status === 409) {
        setLeadError("No hemos enviado tu solicitud porque la política de privacidad ha cambiado. Copia lo que hayas escrito, recarga la página y revísala antes de volver a enviarla.");
        return;
      }
      if (!res.ok) {
        setLeadError("Ahora mismo no he podido registrar la solicitud. Inténtalo de nuevo en unos minutos.");
        return;
      }
      const data = await res.json().catch(() => null);
      codigoPorCorreo = data?.acceso === "correo";
    } catch {
      setLeadError("Ahora mismo no he podido registrar la solicitud. Inténtalo de nuevo en unos minutos.");
      return;
    } finally {
      setSendingLead(false);
    }

    push(
      "user",
      `${intentLabel(intent)} · ${safeName || "Sin nombre"} · ${contact}`,
    );
    push(
      "bot",
      "Listo. Hemos registrado tu solicitud. Te contactaremos con los datos que nos has dejado.",
    );
    if (persona === "comprador") {
      push(
        "bot",
        codigoPorCorreo
          ? `Puedes seguirla en tu área de comprador. Si aún no tienes acceso con este correo, te enviaremos a él un código para entrar. Si ya tenías uno, sigue siendo válido. ¿No te llega o lo has perdido? Pídelo en ${TITULAR.email}.`
          : `Puedes seguirla en tu área de comprador con un código de acceso. Si aún no lo tienes, pídelo en ${TITULAR.email}.`,
        { href: "/comprador", texto: "Ir a mi área" },
      );
    }
    setLeadIntent(null);
    clearLeadFields();
  };

  const handleSend = () => {
    const text = draft.trim();
    if (!text) return;
    setDraft("");
    push("user", text);

    const t = normalize(text);
    if (t.includes("oferta") || t.includes("reserv") || t.includes("senal")) return startLead("oferta");
    if (t.includes("visita") || t.includes("ver inmueble") || t.includes("ensen")) return startLead("visita");
    if (t.includes("precio") || t.includes("gasto") || t.includes("condicion")) return answerPrice();
    if (t.includes("ubic") || t.includes("direccion") || t.includes("zona")) return answerLocation();
    if (t.includes("verific")) return answerVerification();
    if (t.includes("certific") || t.includes("premium")) return answerCertification();
    if (t.includes("propiet")) return ownerHelp();
    if (t.includes("arras") || t.includes("notar") || t.includes("estado")) return ownerStatus();
    if (t.includes("document") || t.includes("nota simple")) return persona === "propietario" ? ownerDocs() : buyerDocs();
    if (t.includes("resumen") || t.includes("caracteristica")) return describeListing();
    startLead("info");
  };

  return (
    <div className="v2-chat fixed bottom-5 right-5 z-40">
      {open ? (
        <div className="w-[390px] max-w-[calc(100vw-40px)] overflow-hidden rounded-[28px] border border-white/20 bg-[color:var(--surface)] shadow-[0_24px_80px_rgba(11,29,51,0.24)] ring-1 ring-[#F2C14E]/20">
          <div className="flex items-center justify-between gap-4 border-b border-white/10 bg-[#0B1D33] px-5 py-4 text-white">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white shadow-sm">
                <Image src="/brand/verifika2_mark.svg" alt="" width={22} height={22} />
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold tracking-tight">
                  Asistente Verifika2
                </p>
                <p className="truncate text-xs text-white/62">
                  {persona === "comprador"
                    ? "Comprador / inquilino"
                    : "Propietario"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  setPersona((p) => (p === "comprador" ? "propietario" : "comprador"))
                }
                className="inline-flex h-9 items-center justify-center rounded-full border border-white/18 bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/16"
              >
                Cambiar
              </button>
              <button
                type="button"
                onClick={resetConversation}
                className="hidden h-9 items-center justify-center rounded-full border border-white/18 bg-white/10 px-3 text-xs font-medium text-white hover:bg-white/16 sm:inline-flex"
              >
                Empezar de nuevo
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/18 bg-white/10 text-sm font-semibold text-white hover:bg-white/16"
                aria-label="Cerrar chat"
              >
                x
              </button>
            </div>
          </div>

          <div ref={scrollRef} className="max-h-[470px] overflow-auto px-5 py-4">
            {listing ? (
              <div className="mb-4 rounded-3xl border border-[#e7d7aa] bg-[#fffaf0] px-4 py-3 shadow-sm">
                <p className="truncate text-sm font-semibold">{listing.title}</p>
                <p className="pt-1 text-xs leading-5 text-slate-600">
                  {[listing.priceLabel, listing.city, listing.detailsShort]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
            ) : null}

            <div className="space-y-3">
              {messages.map((message) => (
                <div
                  key={message.id}
                  className={`flex ${
                    message.role === "user" ? "justify-end" : "justify-start"
                  }`}
                >
                  <div
                    className={`max-w-[86%] rounded-3xl px-4 py-3 text-sm leading-6 ${
                      message.role === "user"
                        ? "bg-[#0B1D33] text-white shadow-sm"
                        : "border border-[#dce3ec] bg-[#f8fafc] text-slate-800"
                    }`}
                  >
                    {message.text}
                    {message.enlace?.href === "/comprador" ? (
                      <Link href="/comprador" className="mt-3 flex h-11 w-fit items-center rounded-full bg-[#0B1D33] px-5 font-semibold text-white hover:bg-[#0F2742]">
                        {message.enlace.texto}
                      </Link>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-4">
              <div className="flex flex-wrap gap-2">
                {persona === "comprador" ? (
                  <>
                    <Quick onClick={() => handleQuick("resumen")}>Resumen</Quick>
                    <Quick onClick={() => handleQuick("precio")}>Precio</Quick>
                    <Quick onClick={() => handleQuick("ubicacion")}>Ubicación</Quick>
                    <Quick onClick={() => handleQuick("verificacion")}>Verificación</Quick>
                    <Quick onClick={() => handleQuick("documentacion")}>Documentación</Quick>
                    <Quick onClick={() => handleQuick("visita")}>Visita</Quick>
                    <Quick onClick={() => handleQuick("oferta")}>Oferta</Quick>
                    <Quick onClick={() => handleQuick("info")}>Info</Quick>
                    <Quick onClick={() => handleQuick("propietario")}>Tengo un inmueble</Quick>
                  </>
                ) : (
                  <>
                    <Quick onClick={() => handleQuick("estado")}>Estado</Quick>
                    <Quick onClick={() => handleQuick("docs")}>Documentación</Quick>
                    <Quick onClick={() => handleQuick("info")}>Contacto</Quick>
                    <Quick onClick={() => handleQuick("verificacion")}>Verificación</Quick>
                  </>
                )}
              </div>
              <div className="pt-3 flex flex-wrap gap-3 text-xs text-slate-600">
                <Link className="hover:text-[color:var(--foreground)]" href="/verificacion">
                  Verificación
                </Link>
                <Link className="hover:text-[color:var(--foreground)]" href="/certificacion">
                  Dossier
                </Link>
                <Link className="hover:text-[color:var(--foreground)]" href="/propietarios">
                  Propietarios
                </Link>
                <Link className="hover:text-[color:var(--foreground)]" href="/como-funciona">
                  Cómo funciona
                </Link>
              </div>
            </div>

            {leadIntent ? (
              <div className="pt-5">
                <div className="rounded-[28px] border border-[#dce3ec] bg-white p-4 shadow-sm">
                  <p className="text-sm font-semibold tracking-tight">
                    {intentLabel(leadIntent)}
                  </p>
                  <form className="pt-3 grid gap-2" onSubmit={submitLead}>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        value={leadName}
                        onChange={(e) => setLeadName(e.target.value)}
                        placeholder="Nombre"
                        aria-label="Nombre"
                        autoComplete="name"
                        className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                      />
                      <select
                        value={leadUrgency}
                        aria-label="Prioridad"
                        onChange={(e) => setLeadUrgency(e.target.value)}
                        className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                      >
                        <option value="">Prioridad</option>
                        <option value="hoy">Hoy</option>
                        <option value="48h">Próximas 48h</option>
                        <option value="semana">Esta semana</option>
                      </select>
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        value={leadPhone}
                        onChange={(e) => setLeadPhone(e.target.value)}
                        type="tel"
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="Teléfono"
                        aria-label="Teléfono"
                        className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                      />
                      <input
                        value={leadEmail}
                        onChange={(e) => setLeadEmail(e.target.value)}
                        type="email"
                        autoComplete="email"
                        placeholder="Email"
                        aria-label="Email"
                        className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                      />
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        value={leadSchedule}
                        onChange={(e) => setLeadSchedule(e.target.value)}
                        placeholder="Horario preferido"
                        aria-label="Horario preferido"
                        className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                      />
                      <input
                        value={leadBudget}
                        onChange={(e) => setLeadBudget(e.target.value)}
                        placeholder={leadIntent === "oferta" ? "Importe oferta" : "Presupuesto"}
                        aria-label={leadIntent === "oferta" ? "Importe oferta" : "Presupuesto"}
                        className="w-full rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                      />
                    </div>
                    <textarea
                      value={leadNote}
                      onChange={(e) => setLeadNote(e.target.value)}
                      rows={3}
                      placeholder="Mensaje o condiciones"
                      aria-label="Mensaje o condiciones"
                      className="w-full resize-y rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 py-3 text-sm outline-none focus:border-slate-400"
                    />
                    <label className="flex items-start gap-3 rounded-2xl bg-[color:var(--surface-2)] px-4 py-3 text-sm leading-6 text-slate-700">
                      <input
                        type="checkbox"
                        required
                        checked={leadConsent}
                        onChange={(e) => setLeadConsent(e.target.checked)}
                        className="mt-0.5 h-5 w-5 shrink-0"
                      />
                      <span>
                        He leído la{" "}
                        <Link href="/privacidad" target="_blank" className="underline underline-offset-2">
                          política de privacidad
                        </Link>{" "}
                        y acepto que {TITULAR.razonSocial}
                        {listing ? " y la agencia que publica este inmueble traten" : " trate"} mis datos para gestionar
                        esta solicitud y contactarme.
                      </span>
                    </label>
                    {leadError ? (
                      <p ref={errorRef} role="alert" className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                        {leadError}
                      </p>
                    ) : null}
                    <button
                      type="submit"
                      disabled={sendingLead}
                      className="inline-flex h-11 items-center justify-center rounded-full bg-[#0B1D33] px-5 text-sm font-medium text-white hover:bg-[#0F2742] disabled:opacity-60"
                    >
                      {sendingLead ? "Enviando..." : "Enviar solicitud"}
                    </button>
                    <p className="text-xs leading-5 text-slate-600">
                      Guardamos también la página desde la que escribes{listing ? " y el inmueble" : ""}.
                      {persona === "comprador"
                        ? " Para seguirla en tu área de comprador necesitas un código: al enviarla te decimos cómo conseguirlo."
                        : ""}
                    </p>
                  </form>
                </div>
              </div>
            ) : null}
          </div>

          <div className="border-t border-[color:var(--border)] bg-[#fbfcfe] px-5 py-4">
            <div className="flex gap-2">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSend();
                }}
                placeholder="Escribe aquí..."
                className="h-11 min-w-0 flex-1 rounded-2xl border border-[color:var(--border)] bg-[color:var(--surface)] px-4 text-sm outline-none focus:border-slate-400"
              />
              <button
                type="button"
                onClick={handleSend}
                className="inline-flex h-11 items-center justify-center rounded-2xl bg-[#0B1D33] px-4 text-sm font-medium text-white hover:bg-[#0F2742]"
              >
                Enviar
              </button>
            </div>
            <p className="pt-2 text-[11px] leading-4 text-slate-500">
              Asistente comercial guiado. No sustituye asesoramiento legal ni confirmación documental final.
            </p>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="inline-flex h-12 min-w-12 items-center justify-center gap-2 rounded-full bg-[#0B1D33] px-3 sm:px-5 text-sm font-semibold text-white shadow-[0_18px_54px_rgba(11,29,51,0.38)] ring-2 ring-[#F2C14E]/30 hover:bg-[#0F2742]"
          aria-label="Abrir el asistente"
        >
          <Image src="/brand/verifika2_mark.svg" alt="" width={18} height={18} className="rounded-full bg-white p-0.5" />
          {/* El mismo texto que el asistente del CRM: según la página salía «Chat» o «¿Buscas inmueble?». */}
          <span className={scope === "listing" ? "hidden" : "hidden sm:inline"}>¿Buscas inmueble?</span>
          <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
        </button>
      )}
    </div>
  );
}

function Quick({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-9 items-center justify-center rounded-full border border-[#d9e0ea] bg-[#f8fafc] px-3 text-xs font-medium text-slate-700 hover:border-[#F2C14E] hover:bg-white"
    >
      {children}
    </button>
  );
}
