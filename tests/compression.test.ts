import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  BROTLI_QUALITY,
  GZIP_LEVEL,
  measureCompression,
} from '../src/core/compression/compressionAnalyzer.ts';

describe('Compression Analyzer (Node.js zlib)', () => {
  it('measures exact Gzip size matching zlib.gzipSync', () => {
    const source = Buffer.from(
      'export function calculateTotal(items) { return items.reduce((a, b) => a + b.price, 0); }\n'.repeat(
        80,
      ),
      'utf8',
    );
    const result = measureCompression(source);
    const expectedGzip = zlib.gzipSync(source, { level: GZIP_LEVEL }).byteLength;

    expect(result.rawBytes).toBe(source.byteLength);
    expect(result.gzipBytes).toBe(expectedGzip);
    expect(result.gzipBytes).toBeLessThan(result.rawBytes);
  });

  it('measures exact Brotli size matching zlib.brotliCompressSync', () => {
    const source = Buffer.from(
      '.card { display: flex; padding: 16px; border: 1px solid #1e293b; }\n'.repeat(120),
      'utf8',
    );
    const result = measureCompression(source);
    const expectedBrotli = zlib.brotliCompressSync(source, {
      params: {
        [zlib.constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY,
        [zlib.constants.BROTLI_PARAM_SIZE_HINT]: source.byteLength,
      },
    }).byteLength;

    expect(result.brotliBytes).toBe(expectedBrotli);
    expect(result.brotliBytes).toBeLessThan(result.rawBytes);
  });

  it('handles zero-byte empty files safely without NaN or Infinity', () => {
    const result = measureCompression(Buffer.alloc(0));
    expect(result).toEqual({
      rawBytes: 0,
      gzipBytes: 0,
      brotliBytes: 0,
      gzipRatio: 1,
      brotliRatio: 1,
      gzipSavingsBytes: 0,
      brotliSavingsBytes: 0,
      gzipSavingsPercent: 0,
      brotliSavingsPercent: 0,
    });
  });

  it('measures incompressible high-entropy binary assets accurately', () => {
    const binaryData = crypto.randomBytes(8192);
    const result = measureCompression(binaryData);

    expect(result.rawBytes).toBe(8192);
    expect(result.gzipBytes).toBeGreaterThan(8000);
    expect(result.brotliBytes).toBeGreaterThan(8000);
    expect(Number.isFinite(result.gzipRatio)).toBe(true);
    expect(Number.isFinite(result.brotliRatio)).toBe(true);
  });

  it('computes accurate compression savings bytes, percentages, and ratios', () => {
    const content = Buffer.from('const repeatedToken = "bundlescope";\n'.repeat(200), 'utf8');
    const result = measureCompression(content);

    expect(result.gzipSavingsBytes).toBe(result.rawBytes - result.gzipBytes);
    expect(result.brotliSavingsBytes).toBe(result.rawBytes - result.brotliBytes);
    expect(result.gzipSavingsPercent).toBeGreaterThan(80);
    expect(result.brotliSavingsPercent).toBeGreaterThan(85);
    expect(result.gzipRatio).toBeCloseTo(result.gzipBytes / result.rawBytes, 3);
    expect(result.brotliRatio).toBeCloseTo(result.brotliBytes / result.rawBytes, 3);
  });
});
