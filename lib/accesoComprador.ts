import { after } from "next/server";
import { enviaCodigoDeComprador, hayCorreo } from "@/lib/avisos/correo";
import { alHub } from "@/lib/avisos/envio";
import { demasiadas, origenDe } from "@/lib/avisos/freno";

// La misma forma que acepta el lead-hub (normalizeEmail): si no, se anunciaría un correo que no sale.
const CORREO = /^[^\s@<>,;:"()[\]\\]+@[^\s@<>,;:"()[\]\\]+\.[a-z0-9-]{2,}$/i;

/**
 * Da acceso al área de comprador a quien deja su correo y le envía allí el código, que
 * nunca vuelve al navegador. Quien no deja correo se lo pide a la agencia.
 *
 * Devuelve si se puede enviar, no si se ha enviado: el trabajo va después de responder, para
 * que ni el texto ni lo que tarda digan si ese correo ya tenía acceso.
 */
export function daAccesoDeComprador(request: Request, { email, name }: { email: string; name?: string }) {
  if (!hayCorreo() || email.length > 254 || !CORREO.test(email)) return false;
  if (demasiadas(`acceso:${origenDe(request)}`, 10) || demasiadas("acceso:todos", 300)) return false;

  after(async () => {
    try {
      const res = await alHub("/v1/buyers/access", { email, name });
      if (!res.ok) throw new Error(`hub_${res.status}`);
      const { code } = (await res.json()) as { code?: string };
      if (!code) return;
      try {
        await enviaCodigoDeComprador({ email, code });
      } catch (error) {
        await alHub("/v1/buyers/access/discard", { email, code }).catch(() => null);
        throw error;
      }
    } catch (error) {
      console.error("[acceso-comprador] envío fallido", (error as { code?: string })?.code || (error as Error)?.name || "error");
    }
  });
  return true;
}
