import PaginaNoEncontrada from "@/components/site/PaginaNoEncontrada";

export default function InmuebleNoEncontrado() {
  return (
    <PaginaNoEncontrada
      titulo="Este inmueble ya no está publicado"
      texto="Puede que se haya vendido, alquilado o que la propiedad lo haya retirado. Mira los que siguen disponibles: cada anuncio enseña lo que consta comprobado."
    />
  );
}
