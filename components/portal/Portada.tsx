"use client";

import Link from "next/link";
import Buscador from "@/components/portal/Buscador";
import Fila from "@/components/portal/Fila";
import Foto from "@/components/portal/Foto";
import { paraTi } from "@/lib/portal/buscar";
import { useMemoria } from "@/lib/portal/memoria";
import { euros, type Tarjeta } from "@/lib/portal/tarjeta";

const VIVIENDA = ["piso", "casa", "ático"];
const MINIMO_POR_FILA = 3;

export default function Portada({ todos, reto }: { todos: Tarjeta[]; reto: Tarjeta | null }) {
  const m = useMemoria();
  const guardados = Object.keys(m.guardados);
  const conFoto = todos.filter((t) => t.fotos.length);
  const heroe = conFoto.find((t) => VIVIENDA.includes(t.tipo)) || conFoto[0];

  const nuevos = m.anterior ? todos.filter((t) => t.publicado && Date.parse(t.publicado) > Date.parse(m.anterior)) : [];
  const cambios = todos.flatMap((t) => {
    const g = m.guardados[t.id];
    return g && g.precio && t.precio && g.precio !== t.precio
      ? [{ t, nota: t.precio < g.precio ? `Ha bajado ${euros(g.precio - t.precio)} desde que la guardaste` : `Ha subido ${euros(t.precio - g.precio)} desde que la guardaste` }]
      : [];
  });
  const novedades = [...cambios, ...nuevos.filter((t) => !cambios.some((c) => c.t.id === t.id)).map((t) => ({ t, nota: "Nuevo desde tu última visita" }))];

  const sugeridos = guardados.length
    ? paraTi(todos, guardados, m.descartados).filter((s) => s.porque).slice(0, 10)
        .map(({ t, porque }) => ({ t, nota: `Se parece a: ${porque!.titulo}` }))
    : [];

  const filas = [
    { titulo: "Con terraza", items: todos.filter((t) => t.extras.includes("Terraza")), verTodo: "/inmuebles?q=terraza" },
    { titulo: "Hasta 250.000 €", items: todos.filter((t) => VIVIENDA.includes(t.tipo) && t.operacion === "venta" && t.precio > 0 && t.precio <= 250000), verTodo: "/inmuebles?q=hasta%20250.000" },
    { titulo: "Casas y chalets", items: todos.filter((t) => t.tipo === "casa"), verTodo: "/inmuebles?tipo=casa" },
    { titulo: "En alquiler", items: todos.filter((t) => t.operacion === "alquiler"), verTodo: "/inmuebles?operacion=alquiler" },
  ].filter((f) => f.items.length >= MINIMO_POR_FILA);

  return (
    <main className="flex-1 pb-12">
      <section className="relative isolate flex min-h-[62svh] items-end overflow-hidden bg-[#0B1D33] text-white md:min-h-[540px]">
        {heroe ? <Foto src={heroe.fotos[0]} alt="" sizes="100vw" prioridad className="-z-10" /> : null}
        <div className="absolute inset-0 -z-10 bg-gradient-to-t from-[#0B1D33]/95 via-[#0B1D33]/45 via-45% to-transparent" />
        <div className="mx-auto w-full max-w-7xl px-5 pb-10 pt-24">
          <h1 className="max-w-2xl text-balance text-4xl font-semibold leading-[1.08] tracking-tight md:text-6xl">
            ¿Qué casa te apetece mirar hoy?
          </h1>
          <div className="pt-6"><Buscador /></div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-4 text-sm font-medium">
            <Link href="/descubrir" className="inline-flex h-11 items-center rounded-full bg-white/15 px-5 font-semibold backdrop-blur hover:bg-white/25">
              Pasar casas una a una
            </Link>
            {heroe ? (
              <Link href={`/inmuebles/${heroe.id}`} className="inline-flex min-h-11 items-center text-white/85 underline underline-offset-4">
                La de la foto: {heroe.lugar}, {heroe.precioLabel}
              </Link>
            ) : null}
          </div>
        </div>
      </section>

      {!todos.length ? (
        <p className="mx-auto max-w-xl px-5 pt-14 text-center text-slate-700">
          Ahora mismo no podemos enseñarte los inmuebles. Vuelve a intentarlo en unos minutos.
        </p>
      ) : null}

      <Fila titulo="Desde tu última visita" items={novedades} />
      <Fila titulo="Para ti" texto="Elegidos por lo que has guardado." items={sugeridos} />
      <Fila titulo="Recién llegados" items={todos.slice(0, 12).map((t) => ({ t }))} verTodo="/inmuebles" prioridad />

      {reto ? (
        <section className="mx-auto w-full max-w-7xl px-5 pt-12">
          <Link href="/adivina" className="group grid overflow-hidden rounded-3xl bg-[#F2C14E] text-[#0B1D33] md:grid-cols-2">
            <span className="relative block aspect-[16/10] md:aspect-auto md:min-h-[300px]">
              <Foto src={reto.fotos[0]} alt="" sizes="(max-width: 768px) 92vw, 620px" />
            </span>
            <span className="flex flex-col justify-center p-6 md:p-10">
              <span className="text-3xl font-semibold tracking-tight md:text-4xl">{VIVIENDA.includes(reto.tipo) ? "¿Cuánto cuesta esta casa?" : "¿Cuánto cuesta?"}</span>
              <span className="pt-3 text-base">Mira las fotos, di un precio y comprueba si tienes ojo. Cada día, una nueva selección.</span>
              <span className="mt-6 inline-flex h-12 w-fit items-center rounded-full bg-[#0B1D33] px-6 font-semibold text-white group-hover:bg-[#0F2742]">Jugar</span>
            </span>
          </Link>
        </section>
      ) : null}

      {filas.map((f) => (
        <Fila key={f.titulo} titulo={f.titulo} items={f.items.slice(0, 12).map((t) => ({ t }))} verTodo={f.verTodo} />
      ))}

      <section className="mx-auto grid w-full max-w-7xl gap-4 px-5 pt-14 md:grid-cols-3">
        <Puerta href="/verificacion" titulo="Qué está comprobado y qué falta" texto="Cada anuncio enseña qué papeles constan en la agencia y cuáles faltan." />
        <Puerta href="/propietarios" titulo="Quiero vender mi casa" texto="Solicita publicar tu inmueble. Tu agencia te dará un enlace para seguir las visitas y las ofertas." />
        <Puerta href="/plataforma" titulo="Soy una inmobiliaria" texto="Publica tu cartera desde el CRM y recibe en él las solicitudes." />
      </section>
    </main>
  );
}

function Puerta({ href, titulo, texto }: { href: string; titulo: string; texto: string }) {
  return (
    <Link href={href} className="group rounded-2xl border border-[color:var(--border)] bg-white p-5 hover:border-slate-400">
      <span className="block font-semibold group-hover:underline">{titulo}</span>
      <span className="block pt-1 text-sm leading-6 text-slate-600">{texto}</span>
    </Link>
  );
}
