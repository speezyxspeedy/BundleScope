import express, { type Express } from 'express';
import { DEFAULT_COMPRESSION_SETTINGS } from '../core/compression/compressionAnalyzer.ts';
import { SUPPORTED_METADATA_FORMATS } from '../core/metadata/metadataDetector.ts';
import { apiErrorHandler } from './middleware/validation.ts';
import analyzeRoutes from './routes/analyze.ts';
import budgetsRoutes from './routes/budgets.ts';
import compareRoutes from './routes/compare.ts';

export function createApiRouter(): express.Router {
  const api = express.Router();

  api.use(express.json({ limit: '15mb' }));

  api.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'BundleScope',
      timestamp: new Date().toISOString(),
      compression: DEFAULT_COMPRESSION_SETTINGS,
    });
  });

  api.get('/metadata/formats', (_req, res) => {
    res.json({
      formats: SUPPORTED_METADATA_FORMATS,
    });
  });

  api.use(analyzeRoutes);
  api.use(compareRoutes);
  api.use(budgetsRoutes);

  api.use((_req, res) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'API endpoint not found.',
      },
    });
  });

  api.use(apiErrorHandler);

  return api;
}

export function createStandaloneApiApp(): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use('/api', createApiRouter());
  return app;
}

export function startStandaloneApiServer(options?: { port?: number; host?: string }) {
  const host = options?.host ?? process.env.HOST ?? '127.0.0.1';
  const port = options?.port ?? Number(process.env.API_PORT || 3001);
  const app = createStandaloneApiApp();
  return app.listen(port, host, () => {
    console.log(`BundleScope API listening on http://${host}:${port}`);
  });
}
