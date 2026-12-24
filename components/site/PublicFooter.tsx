import Link from "next/link";

const year = new Date().getFullYear();

export default function PublicFooter() {
  return (
    <footer className="border-t border-[color:var(--border)] bg-[color:var(--surface)]">
      <div className="mx-auto w-full max-w-6xl px-6 py-10">
        <div className="grid gap-8 md:grid-cols-4">
          <div className="md:col-span-2">
            <p className="text-sm font-semibold tracking-tight">Verifika2</p>
            <p className="pt-3 max-w-md text-sm leading-6 text-slate-600">
              Portal inmobiliario con las comprobaciones de cada anuncio a la vista. Menos incertidumbre, más
              trazabilidad y confianza para comprador, inquilino y propietario.
            </p>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">
              Producto
            </p>
            <div className="pt-3 grid gap-2 text-sm text-slate-700">
              <Link className="hover:underline" href="/inmuebles">
                Inmuebles
              </Link>
              <Link className="hover:underline" href="/verificacion">
                Verificación
              </Link>
              <Link className="hover:underline" href="/seguridad-juridica">
                Seguridad jurídica
              </Link>
              <Link className="hover:underline" href="/como-funciona">
                Cómo funciona
              </Link>
              <Link className="hover:underline" href="/certificacion">
                Dossier Verifika2
              </Link>
              <Link className="hover:underline" href="/publicar">
                Portal inmobiliario
              </Link>
            </div>
          </div>

          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-600">
              Accesos
            </p>
            <div className="pt-3 grid gap-2 text-sm text-slate-700">
              <Link className="hover:underline" href="/comprador/acceso">
                Área comprador
              </Link>
              <Link className="hover:underline" href="/compradores">
                Compradores
              </Link>
              <Link className="hover:underline" href="/propietarios/acceso">
                Área propietario
              </Link>
            </div>
          </div>
        </div>

        <div className="pt-8 flex flex-col gap-2 border-t border-[color:var(--border)] text-xs text-slate-500 md:flex-row md:items-center md:justify-between">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p>© {year} Verifika2</p>
            <Link className="hover:underline" href="/aviso-legal">Aviso legal</Link>
            <Link className="hover:underline" href="/privacidad">Privacidad</Link>
            <Link className="hover:underline" href="/cookies">Cookies</Link>
          </div>
          <p>Cada anuncio enseña lo que consta en la ficha de la agencia. No sustituye el consejo legal.</p>
        </div>
      </div>
    </footer>
  );
}
