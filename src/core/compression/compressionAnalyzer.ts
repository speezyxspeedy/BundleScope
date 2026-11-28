import zlib from 'node:zlib';
import type { CompressionResult, CompressionSettings } from '../types/index.ts';

export const GZIP_LEVEL = 6;
export const BROTLI_QUALITY = 6;

export const DEFAULT_COMPRESSION_SETTINGS: CompressionSettings = {
  gzipLevel: GZIP_LEVEL,
  brotliQuality: BROTLI_QUALITY,
  note: `Compression sizes are measured using Node.js zlib (Gzip level ${GZIP_LEVEL}, Brotli quality ${BROTLI_QUALITY}). Actual transfer sizes may differ depending on your CDN, reverse proxy, or server compression settings.`,
};

function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Measures real Gzip and Brotli compressed byte lengths for a file buffer
 * using Node.js native zlib. Never estimates or fabricates numbers.
 */
export function measureCompression(content: Buffer): CompressionResult {
  const rawBytes = content.byteLength;

  if (rawBytes === 0) {
    return {
      rawBytes: 0,
      gzipBytes: 0,
      brotliBytes: 0,
      gzipRatio: 1,
      brotliRatio: 1,
      gzipSavingsBytes: 0,
      brotliSavingsBytes: 0,
      gzipSavingsPercent: 0,
      brotliSavingsPercent: 0,
    };
  }

  const gzipBuffer = zlib.gzipSync(content, {
    level: GZIP_LEVEL,
  });

  const brotliBuffer = zlib.brotliCompressSync(content, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
      [zlib.constants.BROTLI_PARAM_SIZE_HINT]: rawBytes,
    },
  });

  const gzipBytes = gzipBuffer.byteLength;
  const brotliBytes = brotliBuffer.byteLength;

  const gzipRatio = roundTo(gzipBytes / rawBytes, 4);
  const brotliRatio = roundTo(brotliBytes / rawBytes, 4);

  const gzipSavingsBytes = rawBytes - gzipBytes;
  const brotliSavingsBytes = rawBytes - brotliBytes;

  const gzipSavingsPercent = roundTo(((rawBytes - gzipBytes) / rawBytes) * 100, 2);
  const brotliSavingsPercent = roundTo(((rawBytes - brotliBytes) / rawBytes) * 100, 2);

  return {
    rawBytes,
    gzipBytes,
    brotliBytes,
    gzipRatio,
    brotliRatio,
    gzipSavingsBytes,
    brotliSavingsBytes,
    gzipSavingsPercent,
    brotliSavingsPercent,
  };
}
