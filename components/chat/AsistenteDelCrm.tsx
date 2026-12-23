"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

// El asistente de verdad vive en el CRM de la agencia: búsqueda sobre su cartera,
// consentimiento y paso a una persona. Aquí solo se carga y se monta. Si la agencia no
// lo tiene configurado (o el CRM no responde), se queda el chat con guion de siempre.
const VERSION_DEL_WIDGET = "4";

type Widget = { destroy: () => void };
type Montador = {
  mount: (options: {
    siteKey: string;
    listingId?: string;
    baseUrl: string;
    onOpenListing: (id: string) => void;
  }) => Widget;
};

declare global {
  interface Window {
    CRMInmoPortalChatWidget?: Montador;
  }
}

let cargaDelScript: Promise<Montador> | null = null;

function cargaElWidget(crmOrigin: string): Promise<Montador> {
  if (window.CRMInmoPortalChatWidget) return Promise.resolve(window.CRMInmoPortalChatWidget);
  if (cargaDelScript) return cargaDelScript;
  cargaDelScript = new Promise<Montador>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = `${crmOrigin}/inmo-portal-chat-widget.js?v=${VERSION_DEL_WIDGET}`;
    script.async = true;
    script.onload = () =>
      window.CRMInmoPortalChatWidget
        ? resolve(window.CRMInmoPortalChatWidget)
        : reject(new Error("widget_ausente"));
    script.onerror = () => reject(new Error("widget_no_carga"));
    document.head.appendChild(script);
  }).catch((error) => {
    cargaDelScript = null;
    throw error;
  });
  return cargaDelScript;
}

type Props = {
  crmOrigin: string;
  siteKey?: string | null;
  listingId?: string;
  /** El chat con guion, si no hay asistente. */
  children: ReactNode;
};

export default function AsistenteDelCrm({ crmOrigin, siteKey, listingId, children }: Props) {
  const router = useRouter();
  const configurado = Boolean(siteKey && crmOrigin);
  const [estado, setEstado] = useState<"probando" | "listo" | "sin">("probando");

  useEffect(() => {
    if (!siteKey || !crmOrigin) return;
    let vivo = true;
    let widget: Widget | null = null;
    (async () => {
      try {
        const respuesta = await fetch(
          `${crmOrigin}/api/portal_chat/config?site_key=${encodeURIComponent(siteKey)}`,
          { credentials: "omit", cache: "no-store" },
        );
        if (!respuesta.ok) throw new Error("sin_asistente");
        const montador = await cargaElWidget(crmOrigin);
        if (!vivo) return;
        widget = montador.mount({
          siteKey,
          listingId: listingId || "",
          baseUrl: crmOrigin,
          onOpenListing: (id) => router.push(`/inmuebles/${encodeURIComponent(id)}`),
        });
        setEstado("listo");
      } catch {
        if (vivo) setEstado("sin");
      }
    })();
    return () => {
      vivo = false;
      widget?.destroy();
    };
  }, [crmOrigin, siteKey, listingId, router]);

  return !configurado || estado === "sin" ? <>{children}</> : null;
}
