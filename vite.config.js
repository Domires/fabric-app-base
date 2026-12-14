import { rayfinLocalDev } from "@microsoft/rayfin-local-dev/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

export default defineConfig(({ mode }) => {
  // "npm run dev" (rayfin dev) grava em .env.local a porta reservada para este projeto (VITE_PORT)
  // e já a cadastra no login do app publicado. strictPort impede o Vite de trocar de porta sozinho.
  const env = loadEnv(mode, process.cwd(), "VITE_");
  const port = env.VITE_PORT ? Number(env.VITE_PORT) : undefined;

  return {
    // rayfinLocalDev: no "npm run dev", manda as chamadas de função para o host local das funções
    plugins: [react(), rayfinLocalDev()],
    ...(port ? { server: { port, strictPort: true } } : {}),
    // o SDK do Rayfin exige ES2022 no build (no Vite 8 não existem mais as opções esbuild/esbuildOptions)
    build: { outDir: "dist", target: "es2022" },
  };
});
