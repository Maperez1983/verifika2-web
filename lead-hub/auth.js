import crypto from "crypto";

export function bearerToken(req) {
  const header = req.headers.authorization || "";
  const [kind, token] = header.split(" ");
  if (kind !== "Bearer") return "";
  return token || "";
}

export function safeEqual(a, b) {
  try {
    const aa = Buffer.from(a);
    const bb = Buffer.from(b);
    if (aa.length !== bb.length) return false;
    return crypto.timingSafeEqual(aa, bb);
  } catch {
    return false;
  }
}

// Única comprobación del token compartido con el portal. Se monta delante de todas las
// rutas /v1 en server.js: antes estaba copiada a mano en cada ruta, y una ruta nueva sin
// la copia habría dejado datos personales abiertos.
export function requireHubToken(hubToken) {
  return function hubTokenMiddleware(req, res, next) {
    if (!hubToken) {
      res.status(500).json({ ok: false, error: "hub_not_configured" });
      return;
    }
    const token = bearerToken(req);
    if (!token || !safeEqual(token, hubToken)) {
      res.status(401).json({ ok: false, error: "unauthorized" });
      return;
    }
    next();
  };
}
