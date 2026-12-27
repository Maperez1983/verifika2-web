// Freno en memoria por conexión y total: los formularios envían correos a quien se les diga.
const HORA = 60 * 60_000;
const peticiones = new Map<string, number[]>();
export function demasiadas(clave: string, maximo: number) {
  const ahora = Date.now();
  if (peticiones.size > 5000) {
    for (const [k, v] of peticiones) if (v[v.length - 1] < ahora - HORA) peticiones.delete(k);
  }
  const recientes = (peticiones.get(clave) || []).filter((t) => t > ahora - HORA);
  if (recientes.length >= maximo) return true;
  peticiones.set(clave, [...recientes, ahora]);
  return false;
}

export function origenDe(request: Request) {
  const conexion = (request.headers.get("cf-connecting-ip") || request.headers.get("x-forwarded-for") || "").split(",")[0].trim() || "sin-ip";
  // En IPv6 cada casa tiene un bloque entero (/64): se cuenta el bloque, no la dirección.
  return conexion.includes("::") ? conexion.split("::")[0].split(":").slice(0, 4).join(":") : conexion.includes(":") ? conexion.split(":").slice(0, 4).join(":") : conexion;
}
