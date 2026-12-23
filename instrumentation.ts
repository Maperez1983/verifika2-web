export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { programaAvisos } = await import("@/lib/avisos/envio");
  programaAvisos();
}
