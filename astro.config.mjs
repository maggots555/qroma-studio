import { defineConfig } from "astro/config";
import react from "@astrojs/react";
import { ortWasmPlugin } from "./scripts/vite-ort-wasm.mjs";

// Sin QROMA_BASE el editor se sirve en la raíz ("/").
// Si se despliega en una subruta (por ejemplo GitHub Pages), define QROMA_BASE=/qroma-studio.
const base = process.env.QROMA_BASE || "/";

export default defineConfig({
  base,
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    plugins: [ortWasmPlugin(base)],
    optimizeDeps: {
      // Evita que Vite pre-empaquete onnxruntime-web y rompa la carga dinámica de sus archivos WASM.
      exclude: ["onnxruntime-web"],
    },
    build: {
      rolldownOptions: {
        // @audio/encode-aac-fdk es opcional para HE-AAC y se omite por su licencia Fraunhofer FDK;
        // Qroma solo usa el perfil libre AAC-LC (FFmpeg WASM / WebCodecs).
        external: ["@audio/encode-aac-fdk"],
      },
    },
  },
});
