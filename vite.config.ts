import netlify from '@netlify/vite-plugin-tanstack-start';
import { tanstackStart } from '@tanstack/react-start/plugin/vite';
import viteReact from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  resolve: { tsconfigPaths: true },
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
});
