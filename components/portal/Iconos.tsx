type P = { className?: string };
const base = { fill: "none", stroke: "currentColor", strokeWidth: 1.9, strokeLinecap: "round", strokeLinejoin: "round", viewBox: "0 0 24 24", "aria-hidden": true } as const;

export const IcoCorazon = ({ className = "h-5 w-5", lleno = false }: P & { lleno?: boolean }) => (
  <svg {...base} className={className} fill={lleno ? "currentColor" : "none"}><path d="M12 20.5s-7.5-4.6-9.3-9.2C1.4 7.9 3.4 4.8 6.7 4.8c2.2 0 3.9 1.2 5.3 3.1 1.4-1.9 3.1-3.1 5.3-3.1 3.3 0 5.3 3.1 4 6.5-1.8 4.6-9.3 9.2-9.3 9.2z" /></svg>
);
export const IcoCasa = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}><path d="M3.5 11 12 4l8.5 7M5.5 9.5V20h13V9.5M10 20v-5.5h4V20" /></svg>
);
export const IcoLupa = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
);
export const IcoFotos = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}><rect x="6" y="3" width="12" height="18" rx="2.5" /><path d="M2.5 7v10M21.5 7v10" /></svg>
);
export const IcoEquis = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}><path d="M6 6l12 12M18 6 6 18" /></svg>
);
export const IcoCompartir = ({ className = "h-5 w-5" }: P) => (
  <svg {...base} className={className}><path d="M12 15V4M8 7.5 12 3.5l4 4M5 12.5V20h14v-7.5" /></svg>
);
export const IcoFlecha = ({ className = "h-5 w-5", izquierda = false }: P & { izquierda?: boolean }) => (
  <svg {...base} className={className}><path d={izquierda ? "m14.5 5-7 7 7 7" : "m9.5 5 7 7-7 7"} /></svg>
);
