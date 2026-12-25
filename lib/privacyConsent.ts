import { leadHubFetch } from "@/lib/leadHub";
import type { BuyerSession } from "@/lib/buyerAuth";

// Cambia cuando cambia el texto que se firma o el responsable: quien entró con la versión
// anterior vuelve a aceptar. v2: el responsable pasa a ser Inmovere Proyect.
export const PRIVACY_CONSENT_VERSION = "rgpd-verifika2-v2-2026-12";

export type ConsentPersona = "comprador" | "propietario";

export function consentSubjectForBuyer(session: BuyerSession) {
  return session.buyerId || session.contact;
}

export function consentRedirect(path: "/comprador/tratamiento-datos", next: string) {
  const params = new URLSearchParams();
  params.set("next", next);
  return `${path}?${params.toString()}`;
}

export async function hasPrivacyConsent(persona: ConsentPersona, subjectId: string) {
  if (!subjectId) return false;
  try {
    const url = new URL("/v1/consents/status", "http://local");
    url.searchParams.set("persona", persona);
    url.searchParams.set("subject_id", subjectId);
    url.searchParams.set("version", PRIVACY_CONSENT_VERSION);
    const res = await leadHubFetch(url.pathname + url.search);
    if (!res.ok) return false;
    const data = (await res.json()) as { accepted?: boolean };
    return Boolean(data.accepted);
  } catch {
    return false;
  }
}
