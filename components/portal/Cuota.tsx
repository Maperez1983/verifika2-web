"use client";

import { useState } from "react";
import { euros } from "@/lib/portal/tarjeta";

/** Cuota mensual de un préstamo a tipo fijo (sistema francés). */
export function cuota(capital: number, interes: number, anos: number) {
  const meses = anos * 12;
  const r = interes / 100 / 12;
  return r ? (capital * r) / (1 - (1 + r) ** -meses) : capital / meses;
}

export default function Cuota({ precio }: { precio: number }) {
  const [entrada, setEntrada] = useState(20);
  const [anos, setAnos] = useState(30);
  const [interes, setInteres] = useState(3);
  const ahorro = (precio * entrada) / 100;
  return (
    <section className="rounded-2xl border border-[color:var(--border)] bg-white p-5">
      <h2 className="text-xl font-semibold tracking-tight">¿Cuánto pagaría al mes?</h2>
      <p className="pt-3 text-4xl font-semibold tabular-nums tracking-tight"><output>{euros(cuota(precio - ahorro, interes, anos))}</output><span className="text-base font-medium text-slate-600"> al mes</span></p>
      <div className="grid gap-4 pt-5 sm:grid-cols-3">
        <Barra id="entrada" etiqueta="Pones de entrada" valor={`${euros(ahorro)} (${entrada} %)`} min={0} max={80} paso={5} v={entrada} pon={setEntrada} />
        <Barra id="anos" etiqueta="Plazo" valor={`${anos} años`} min={5} max={40} paso={1} v={anos} pon={setAnos} />
        <Barra id="interes" etiqueta="Interés fijo" valor={`${interes.toLocaleString("es-ES", { minimumFractionDigits: 1 })} %`} min={0.5} max={8} paso={0.1} v={interes} pon={setInteres} />
      </div>
      <p className="pt-4 text-sm leading-6 text-slate-600">Es una cuenta orientativa. Los valores iniciales son un ejemplo: cámbialos por los tuyos. No es una oferta de préstamo ni incluye impuestos, notaría, registro ni seguros.</p>
    </section>
  );
}

function Barra({ id, etiqueta, valor, min, max, paso, v, pon }: {
  id: string; etiqueta: string; valor: string; min: number; max: number; paso: number; v: number; pon: (n: number) => void;
}) {
  return (
    <div>
      <label htmlFor={`cuota-${id}`} className="block text-sm text-slate-600">{etiqueta}<span className="block font-semibold tabular-nums text-[#0B1D33]">{valor}</span></label>
      <input id={`cuota-${id}`} type="range" min={min} max={max} step={paso} value={v} aria-valuetext={valor} onChange={(e) => pon(Number(e.target.value))} className="v2-barra h-11 w-full" />
    </div>
  );
}
