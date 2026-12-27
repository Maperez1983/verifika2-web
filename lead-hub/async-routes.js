const METODOS = ["get", "post", "put", "patch", "delete"];

// El código basta para diagnosticar. El error entero no se escribe: el de PostgreSQL lleva
// los valores de la fila y el de un JSON mal formado, un trozo de lo enviado.
export function codigoDeError(error) {
  return String(error?.code || error?.type || error?.name || "error");
}

// Express 4 no recoge el rechazo de una ruta `async`: Node vuelca el error al log y se para.
// Llámala antes de declarar las rutas; así ninguna ruta nueva depende de acordarse del try.
export function capturaErroresAsync(app) {
  for (const metodo of METODOS) {
    const original = app[metodo].bind(app);
    app[metodo] = (ruta, ...tareas) =>
      original(
        ruta,
        ...tareas.map((tarea) =>
          typeof tarea === "function" && tarea.length < 4
            ? (req, res, next) => Promise.resolve().then(() => tarea(req, res, next)).catch((error) => next(error ?? new Error()))
            : tarea,
        ),
      );
  }
}

// Va detrás de todas las rutas. Del log salen el método, la ruta tal y como está declarada
// (sin los valores de la dirección) y el código.
export function respondeErrores(error, req, res, next) {
  const status = error?.status >= 400 && error?.status < 500 ? error.status : 500;
  console.error("[lead-hub] request failed", req.method, req.route?.path || "-", status, codigoDeError(error));
  if (res.headersSent) {
    res.end();
    return;
  }
  res.status(status).json({ ok: false, error: status === 500 ? "internal_error" : "invalid_request" });
}
