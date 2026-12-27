// Los accesos que la web creó antes de enviar el código por correo se anulan: quien lo
// necesite recibe uno nuevo. Son los que la agencia nunca ha tocado (sin servicios ni
// cambios). Quedan archivados, no borrados, y al cambiar `updated_at` no vuelven a entrar
// aquí, así que se puede reactivar uno a mano sin que el siguiente arranque lo anule.
export async function archivaAccesosAntiguos(db) {
  const { rowCount } = await db.query(`
    update public.buyers set status='archived', updated_at=now()
    where status='active' and services='[]'::jsonb and updated_at=created_at
      and created_at < timestamptz '2026-12-27 00:00:00+00';
  `);
  return rowCount;
}
