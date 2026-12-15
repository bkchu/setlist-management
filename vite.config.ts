import netlify from "@netlify/vite-plugin-tanstack-start";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  resolve: {
    tsconfigPaths: true,
    // Start bundles better-auth into the server; left external, zod would load from the app's v3 instead of better-auth's own v4.
    // The build bundles every dependency; left external, a cold Netlify function spends about 14 seconds reading 1,000 files from node_modules on its first request.
    noExternal: command === "build" ? true : ["zod"],
  },
  environments: {
    ssr: {
      // pdf.js requires this optional package only when it draws in Node, which the server never does.
      build: { rolldownOptions: { external: ["canvas"] } },
    },
  },
  build: {
    // Vite 8's default list drops Safari older than 16.4; this is the Vite 5 default the live site was built with, so older iPads keep working.
    target: ["es2020", "edge88", "firefox78", "chrome87", "safari14"],
  },
  // The react plugin must come after the Start plugin.
  plugins: [
    tanstackStart({ spa: { enabled: true } }),
    netlify({
      dev: {
        // The edge emulator crashes `vite dev` when its Deno binary rejects the flags it passes; the app has no edge functions.
        edgeFunctions: { enabled: false },
        // Left on, every `vite dev` boots a local Postgres in .netlify/db.
        database: { enabled: false },
      },
    }),
    viteReact(),
  ],
}));
