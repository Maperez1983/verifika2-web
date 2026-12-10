// Un teléfono se escribe de mil maneras («600 000 000», «+34 600-000-000») y el
// acceso del comprador lo comparaba letra a letra: el mismo número no entraba. Se
// guarda y se compara sin espacios ni signos y sin el prefijo de España.
export function normalizeContact(value) {
  const text = String(value ?? "").trim().toLowerCase();
  if (!text || text.includes("@")) return text;
  const digits = text.replace(/[\s.\-()]/g, "");
  const spanish = digits.match(/^(?:\+34|0034)?(\d{9})$/);
  return spanish ? spanish[1] : digits;
}

// Lo que se guardó antes de normalizar los teléfonos, para no dejar fuera a nadie.
export function legacyContact(value) {
  return String(value ?? "").trim().toLowerCase();
}
