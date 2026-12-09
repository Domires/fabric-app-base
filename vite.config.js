import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: { port: 5173 }, // a mesma porta de allowedRedirectUris no rayfin.yml
  build: { outDir: "dist", target: "es2022" }, // o SDK do Fabric usa recursos ES2022
});
