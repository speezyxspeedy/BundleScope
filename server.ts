import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApiRouter } from './src/server/index.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function bootstrap(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');

  // Mount local BundleScope analysis API
  app.use('/api', createApiRouter());

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  // Bind to 127.0.0.1 by default locally; allow container/cloud preview override when HOST or Cloud Run env is set
  const defaultHost =
    process.env.K_SERVICE || process.env.APP_URL ? '0.0.0.0' : '127.0.0.1';
  const host = process.env.HOST || defaultHost;

  app.listen(port, host, () => {
    console.log(`BundleScope server listening on http://${host}:${port}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start BundleScope server:', err);
  process.exit(1);
});
