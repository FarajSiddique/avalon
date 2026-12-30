import { cloudflare } from "@cloudflare/vite-plugin";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ isPreview }) => ({
  resolve: { tsconfigPaths: true },
  build: { target: "es2022" },
  plugins: [
    cloudflare({
      viteEnvironment: { name: "ssr" },
      ...(isPreview && { inspectorPort: 0 }),
    }),
    tailwindcss(),
    tanstackStart(),
    viteReact(),
  ],
}));
