import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createApiApp, SUPABASE_URL } from './server/app.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  const app = createApiApp();

  // Vite dev middleware vs production static serving
  if (process.env.NODE_ENV !== 'production') {
    const [{ createServer: createViteServer }, { default: react }, { default: tailwindcss }] = await Promise.all([
      import('vite'),
      import('@vitejs/plugin-react'),
      import('@tailwindcss/vite'),
    ]);
    const uid = typeof process.getuid === 'function' ? process.getuid() : 'user';
    const vite = await createViteServer({
      configFile: false,
      root: __dirname,
      cacheDir: `/tmp/dialisync-vite-cache-${uid}`,
      plugins: [react(), tailwindcss()],
      resolve: {
        alias: {
          '@': __dirname,
        },
      },
      server: {
        middlewareMode: true,
        allowedHosts: true as const,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[DIALISYNC] Server berjalan di http://0.0.0.0:${PORT} (Supabase: ${SUPABASE_URL})`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
