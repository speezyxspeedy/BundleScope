import type { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { ASSET_CATEGORIES } from '../../core/types/index.ts';

export const performanceBudgetSchema = z
  .object({
    totalRawBytes: z.number().finite().nonnegative().nullable().optional(),
    totalGzipBytes: z.number().finite().nonnegative().nullable().optional(),
    totalBrotliBytes: z.number().finite().nonnegative().nullable().optional(),
    maxJavaScriptBytes: z.number().finite().nonnegative().nullable().optional(),
    maxCssBytes: z.number().finite().nonnegative().nullable().optional(),
    maxSingleAssetBytes: z.number().finite().nonnegative().nullable().optional(),
  })
  .strict();

export const largeAssetThresholdsSchema = z
  .object({
    javascriptBytes: z.number().finite().positive().optional(),
    cssBytes: z.number().finite().positive().optional(),
    imageBytes: z.number().finite().positive().optional(),
    fontBytes: z.number().finite().positive().optional(),
    chunkBytes: z.number().finite().positive().optional(),
  })
  .strict();

const assetCategoryEnum = z.enum(ASSET_CATEGORIES as [string, ...string[]]);

const analyzedAssetSchema = z.object({
  fileName: z.string().min(1),
  relativePath: z.string().min(1),
  extension: z.string(),
  assetType: z.string(),
  category: assetCategoryEnum,
  rawBytes: z.number().nonnegative(),
  gzipBytes: z.number().nonnegative(),
  brotliBytes: z.number().nonnegative(),
  gzipRatio: z.number().nonnegative(),
  brotliRatio: z.number().nonnegative(),
  gzipSavingsBytes: z.number(),
  brotliSavingsBytes: z.number(),
  gzipSavingsPercent: z.number(),
  brotliSavingsPercent: z.number(),
  isEntry: z.boolean().optional(),
  isDynamicEntry: z.boolean().optional(),
  isSharedChunk: z.boolean().optional(),
  imports: z.array(z.string()).optional(),
  dynamicImports: z.array(z.string()).optional(),
  importedBy: z.array(z.string()).optional(),
  sourceInputs: z
    .array(
      z.object({
        path: z.string(),
        bytesInOutput: z.number().optional(),
      }),
    )
    .optional(),
  metadataSource: z
    .enum(['vite-manifest', 'esbuild-metafile', 'webpack-stats', 'none'])
    .optional(),
});

export const buildAnalysisReportSchema = z.object({
  schemaVersion: z.literal('1.0.0'),
  tool: z.literal('BundleScope'),
  analyzedAt: z.string(),
  buildName: z.string(),
  analysisMode: z.enum(['metadata-enriched', 'file-level']),
  analysisModeNote: z.string(),
  compressionSettings: z.object({
    gzipLevel: z.number(),
    brotliQuality: z.number(),
    note: z.string(),
  }),
  summary: z.object({
    totalAssets: z.number().nonnegative(),
    totalRawBytes: z.number().nonnegative(),
    totalGzipBytes: z.number().nonnegative(),
    totalBrotliBytes: z.number().nonnegative(),
    totalGzipSavingsBytes: z.number(),
    totalBrotliSavingsBytes: z.number(),
    totalGzipSavingsPercent: z.number(),
    totalBrotliSavingsPercent: z.number(),
    totalJavaScriptBytes: z.number().nonnegative(),
    totalCssBytes: z.number().nonnegative(),
    totalImageBytes: z.number().nonnegative(),
    totalFontBytes: z.number().nonnegative(),
    totalHtmlBytes: z.number().nonnegative(),
    totalJsonBytes: z.number().nonnegative(),
    totalOtherBytes: z.number().nonnegative(),
    largestAsset: z
      .object({
        relativePath: z.string(),
        rawBytes: z.number().nonnegative(),
        category: assetCategoryEnum,
      })
      .nullable(),
  }),
  categoryBreakdown: z.array(
    z.object({
      category: assetCategoryEnum,
      fileCount: z.number().nonnegative(),
      rawBytes: z.number().nonnegative(),
      gzipBytes: z.number().nonnegative(),
      brotliBytes: z.number().nonnegative(),
      sharePercent: z.number().nonnegative(),
    }),
  ),
  assets: z.array(analyzedAssetSchema),
  largeAssets: z.array(
    z.object({
      relativePath: z.string(),
      category: assetCategoryEnum,
      rawBytes: z.number().nonnegative(),
      thresholdBytes: z.number().nonnegative(),
      exceededByBytes: z.number(),
      reason: z.string(),
    }),
  ),
  largeAssetThresholds: z.object({
    javascriptBytes: z.number().positive(),
    cssBytes: z.number().positive(),
    imageBytes: z.number().positive(),
    fontBytes: z.number().positive(),
    chunkBytes: z.number().positive(),
  }),
  metadata: z.any().nullable(),
  budgetEvaluation: z.any().optional(),
  warnings: z.array(z.string()),
});

export const compareRequestSchema = z.object({
  baseline: buildAnalysisReportSchema,
  current: buildAnalysisReportSchema,
});

export const evaluateBudgetRequestSchema = z.object({
  report: buildAnalysisReportSchema,
  budget: performanceBudgetSchema,
});

export const markdownReportRequestSchema = z.object({
  report: buildAnalysisReportSchema,
  comparison: z.any().optional(),
});

export const analyzeFormMetaSchema = z.object({
  buildName: z.string().trim().max(120).optional(),
  paths: z.array(z.string().min(1).max(500)).optional(),
  budget: performanceBudgetSchema.optional(),
  thresholds: largeAssetThresholdsSchema.optional(),
});

export function parseJsonField<T>(
  raw: unknown,
  fieldName: string,
  schema: z.ZodType<T>,
): T | undefined {
  if (raw === undefined || raw === null || raw === '') {
    return undefined;
  }
  let parsed: unknown = raw;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new ApiError(400, 'INVALID_JSON', `Field "${fieldName}" must be valid JSON.`);
    }
  }
  const result = schema.safeParse(parsed);
  if (!result.success) {
    throw new ApiError(
      400,
      'VALIDATION_ERROR',
      `Invalid "${fieldName}" parameter.`,
      result.error.issues.map((i) => ({
        path: i.path.join('.'),
        message: i.message,
      })),
    );
  }
  return result.data;
}

export class ApiError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;

  constructor(statusCode: number, code: string, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
  }
}

export function apiErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof ApiError) {
    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
    });
    return;
  }

  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' || err.code === 'LIMIT_FILE_COUNT' ? 413 : 400;
    res.status(status).json({
      error: {
        code: `UPLOAD_${err.code}`,
        message: err.message,
      },
    });
    return;
  }

  if (err instanceof z.ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed.',
        details: err.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
        })),
      },
    });
    return;
  }

  // Handle JSON syntax errors from express.json()
  if (
    err &&
    typeof err === 'object' &&
    'status' in err &&
    (err as { status?: number }).status === 400
  ) {
    res.status(400).json({
      error: {
        code: 'INVALID_REQUEST_BODY',
        message: 'Malformed JSON request body.',
      },
    });
    return;
  }

  const message =
    err instanceof Error ? err.message : 'An unexpected internal error occurred.';

  // Surface known domain validation messages cleanly as 400
  if (
    message.includes('directory traversal') ||
    message.includes('Invalid asset path') ||
    message.includes('exceeds maximum') ||
    message.includes('Too many files')
  ) {
    res.status(400).json({
      error: {
        code: 'INVALID_INPUT',
        message,
      },
    });
    return;
  }

  res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Failed to process request.',
    },
  });
}
