// Configuração só da página da vitrine (foto de entrega da etapa 2 fase A).
// Fica separada para não mexer em vite.config.ts, que é arquivo que já existe.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  define: { __GERADO_EM__: JSON.stringify(new Date().toISOString()) },
  base: "./",
  build: {
    outDir: "/tmp/ignis-vitrine",
    emptyOutDir: true,
    rollupOptions: { input: "vitrine.html" },
  },
});
