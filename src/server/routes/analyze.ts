import fs from 'node:fs/promises';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { analyzeDirectory, analyzeRawAssets } from '../../core/analysis/analyzeBuild.ts';
import { prepareMemoryAssets } from '../../core/scanner/assetScanner.ts';
import { DEFAULT_SCANNER_OPTIONS } from '../../core/types/index.ts';
import {
  ApiError,
  largeAssetThresholdsSchema,
  parseJsonField,
  performanceBudgetSchema,
} from '../middleware/validation.ts';

const router = Router();

// Strictly in-memory uploads; uploaded build artifacts are never written to disk
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 500,
    fileSize: 25 * 1024 * 1024, // 25 MB per file
    fields: 30,
    fieldSize: 5 * 1024 * 1024,
  },
});

const pathsArraySchema = z.array(z.string().min(1).max(500));

router.post(
  '/analyze',
  upload.array('files', 500),
  (req: Request, res: Response, next: NextFunction) => {
    try {
      const uploadedFiles = (req.files as Express.Multer.File[] | undefined) ?? [];

      if (uploadedFiles.length === 0) {
        throw new ApiError(
          400,
          'NO_FILES_UPLOADED',
          'At least one build asset file must be uploaded in the "files" multipart field.',
        );
      }

      const rawBuildName =
        typeof req.body?.buildName === 'string' ? req.body.buildName.trim() : undefined;
      if (rawBuildName && rawBuildName.length > 120) {
        throw new ApiError(400, 'VALIDATION_ERROR', 'buildName cannot exceed 120 characters.');
      }

      const paths = parseJsonField(req.body?.paths, 'paths', pathsArraySchema);
      if (paths && paths.length !== uploadedFiles.length) {
        throw new ApiError(
          400,
          'VALIDATION_ERROR',
          'Length of "paths" array must match the number of uploaded files.',
        );
      }

      const budget = parseJsonField(req.body?.budget, 'budget', performanceBudgetSchema);
      const thresholds = parseJsonField(
        req.body?.thresholds,
        'thresholds',
        largeAssetThresholdsSchema,
      );

      const memoryInputs = uploadedFiles.map((file, idx) => ({
        relativePath: paths ? paths[idx] : file.originalname,
        content: file.buffer,
      }));

      const scanResult = prepareMemoryAssets(memoryInputs, {
        ...DEFAULT_SCANNER_OPTIONS,
        maxFiles: 500,
      });

      if (scanResult.assets.length === 0) {
        throw new ApiError(
          400,
          'NO_SUPPORTED_FILES',
          'No supported build asset files remained after validation.',
          scanResult.warnings,
        );
      }

      const report = analyzeRawAssets(
        scanResult.assets,
        {
          buildName: rawBuildName || 'Uploaded Build',
          budget,
          thresholds,
        },
        scanResult.warnings,
      );

      res.json(report);
    } catch (err) {
      next(err);
    }
  },
);

const SAMPLES_ROOT = path.resolve(process.cwd(), 'samples');

interface SampleDescriptor {
  id: string;
  name: string;
  description: string;
  bundler: string;
}

const SAMPLE_CATALOG: SampleDescriptor[] = [
  {
    id: 'vite-app-v1',
    name: 'Vite Dashboard Build (v1 Baseline)',
    description: 'Realistic Vite production build with manifest.json, vendor chunk, route chunks, CSS, SVG, and font assets.',
    bundler: 'Vite',
  },
  {
    id: 'vite-app-v2',
    name: 'Vite Dashboard Build (v2 Regression)',
    description: 'Updated Vite build with a heavier charting chunk, added analytics module, and trimmed CSS for comparison testing.',
    bundler: 'Vite',
  },
  {
    id: 'esbuild-app',
    name: 'esbuild SPA Bundle',
    description: 'esbuild production output with metafile.json capturing exact input-to-output module byte contributions.',
    bundler: 'esbuild',
  },
  {
    id: 'webpack-app',
    name: 'Webpack Multi-Chunk Build',
    description: 'Webpack build with stats.json entrypoints, async dynamic chunks, and module attribution.',
    bundler: 'Webpack',
  },
];

const sampleIdSchema = z.string().regex(/^[a-z0-9-]+$/);

router.get('/samples', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const available: SampleDescriptor[] = [];
    for (const sample of SAMPLE_CATALOG) {
      const target = path.resolve(SAMPLES_ROOT, sample.id);
      if (!target.startsWith(SAMPLES_ROOT + path.sep)) continue;
      try {
        const st = await fs.stat(target);
        if (st.isDirectory()) {
          available.push(sample);
        }
      } catch {
        // Sample folder not present
      }
    }
    res.json({ samples: available });
  } catch (err) {
    next(err);
  }
});

router.post('/samples/:sampleId/analyze', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const parsedId = sampleIdSchema.safeParse(req.params.sampleId);
    if (!parsedId.success) {
      throw new ApiError(400, 'INVALID_SAMPLE_ID', 'Invalid sample identifier.');
    }

    const sample = SAMPLE_CATALOG.find((s) => s.id === parsedId.data);
    if (!sample) {
      throw new ApiError(404, 'SAMPLE_NOT_FOUND', `Unknown sample build "${parsedId.data}".`);
    }

    const resolvedDir = path.resolve(SAMPLES_ROOT, sample.id);
    if (!resolvedDir.startsWith(SAMPLES_ROOT + path.sep)) {
      throw new ApiError(400, 'INVALID_SAMPLE_PATH', 'Sample path rejected.');
    }

    const budget = parseJsonField(req.body?.budget, 'budget', performanceBudgetSchema);
    const thresholds = parseJsonField(
      req.body?.thresholds,
      'thresholds',
      largeAssetThresholdsSchema,
    );

    const report = await analyzeDirectory(resolvedDir, {
      buildName: sample.name,
      budget,
      thresholds,
    });

    res.json(report);
  } catch (err) {
    next(err);
  }
});

export default router;
