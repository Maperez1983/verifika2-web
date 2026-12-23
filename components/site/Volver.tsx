"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ultimaBusqueda } from "@/lib/portal/ultima";

export default function Volver({ href, etiqueta }: { href: string; etiqueta: string }) {
  const router = useRouter();
  return (
    <Link
      href={href}
      aria-label={etiqueta}
      onClick={(e) => {
        if (href !== "/inmuebles" || !ultimaBusqueda.direccion || e.metaKey || e.ctrlKey) return;
        e.preventDefault();
        router.push(ultimaBusqueda.direccion);
      }}
      className="-ml-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-xl hover:bg-[color:var(--surface-2)]"
    >
      ←
    </Link>
  );
}
