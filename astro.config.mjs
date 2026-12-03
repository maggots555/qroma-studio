import { defineConfig } from "astro/config";
import react from "@astrojs/react";

// Sin QROMA_BASE el editor se sirve en la raíz ("/").
// Si se despliega en una subruta (por ejemplo GitHub Pages), define QROMA_BASE=/qroma-studio.
const base = process.env.QROMA_BASE || "/";

export default defineConfig({
  base,
  integrations: [react()],
  devToolbar: { enabled: false },
});
