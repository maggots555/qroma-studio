import type { APIRoute } from "astro";
import { publicUrl } from "../editor/publicUrl";

/**
 * Genera el manifiesto Web App (manifest.webmanifest) en tiempo de compilación.
 * Al usar publicUrl(), las rutas funcionan tanto en raíz ("/") como en subruta ("/qroma-studio/").
 */
export const GET: APIRoute = () => {
  const manifest = {
    id: publicUrl("/editor/"),
    name: "Qroma Studio",
    short_name: "Qroma",
    description:
      "Editor de plantillas y diseño gráfico open source 100 % en el navegador con Konva, Kit de diseño local en IndexedDB e IA BYOK.",
    lang: "es-MX",
    // Al abrir la app instalada entra directo al estudio con su animación de arranque.
    start_url: publicUrl("/editor/"),
    scope: publicUrl("/"),
    display: "standalone",
    orientation: "any",
    background_color: "#121316",
    theme_color: "#121316",
    categories: ["design", "graphics", "productivity"],
    icons: [
      {
        src: publicUrl("/icons/icon-192.png"),
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: publicUrl("/icons/icon-512.png"),
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: publicUrl("/icons/icon-maskable-512.png"),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };

  return new Response(JSON.stringify(manifest, null, 2), {
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
    },
  });
};
