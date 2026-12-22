"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

// Una visita por página vista. No usa cookies ni guarda nada en el navegador, así que no
// necesita aviso de cookies: manda solo la ruta, el utm_source y el dominio de procedencia.
export default function PageViewTracker() {
  const pathname = usePathname();

  useEffect(() => {
    if (!pathname || /^\/(admin|api|acceso|comprador)(\/|$)/.test(pathname)) return;
    let utm = "";
    let referrerHost = "";
    try {
      utm = new URLSearchParams(window.location.search).get("utm_source") ?? "";
      referrerHost = document.referrer ? new URL(document.referrer).host : "";
    } catch {}
    fetch("/api/events/page", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: pathname, utm_source: utm, referrer_host: referrerHost }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}
