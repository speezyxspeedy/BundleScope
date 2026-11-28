import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createStandaloneApiApp } from '../src/server/index.ts';

let server: http.Server;
let baseUrl: string;

beforeAll(async () => {
  const app = createStandaloneApiApp();
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') {
    throw new Error('Failed to bind test server');
  }
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('Local Express API Endpoints', () => {
  it('GET /api/health returns healthy service metadata', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('ok');
    expect(body.service).toBe('BundleScope');
    expect(body.compression.gzipLevel).toBe(6);
  });

  it('GET /api/metadata/formats lists Vite, esbuild, and Webpack formats', async () => {
    const res = await fetch(`${baseUrl}/api/metadata/formats`);
    expect(res.status).toBe(200);
    const body = await res.json();
    const ids = body.formats.map((f: { id: string }) => f.id);
    expect(ids).toEqual(['vite-manifest', 'esbuild-metafile', 'webpack-stats']);
  });

  it('POST /api/analyze analyzes multipart uploaded memory buffers without exposing raw source', async () => {
    const formData = new FormData();
    const secret = 'API_UPLOAD_SECRET_CONTENT_CHECK';
    formData.append(
      'files',
      new Blob([`export const msg = "${secret}";\n`.repeat(40)], { type: 'application/javascript' }),
      'app.js',
    );
    formData.append(
      'files',
      new Blob(['body { color: white; }\n'.repeat(25)], { type: 'text/css' }),
      'main.css',
    );
    formData.append('paths', JSON.stringify(['assets/app.js', 'assets/main.css']));
    formData.append('buildName', 'api-upload-test');

    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      body: formData,
    });
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(secret);

    const body = JSON.parse(text);
    expect(body.buildName).toBe('api-upload-test');
    expect(body.summary.totalAssets).toBe(2);
    expect(body.summary.totalBrotliBytes).toBeLessThan(body.summary.totalRawBytes);
  });

  it('POST /api/analyze rejects path traversal filenames with structured 400 error', async () => {
    const formData = new FormData();
    formData.append('files', new Blob(['console.log(1);']), 'evil.js');
    formData.append('paths', JSON.stringify(['../../etc/evil.js']));

    const res = await fetch(`${baseUrl}/api/analyze`, {
      method: 'POST',
      body: formData,
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error.code).toBe('INVALID_INPUT');
  });

  it('POST /api/budgets/evaluate validates payload and evaluates configured budgets', async () => {
    const sampleRes = await fetch(`${baseUrl}/api/samples/vite-app-v1/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    expect(sampleRes.status).toBe(200);
    const report = await sampleRes.json();

    const evalRes = await fetch(`${baseUrl}/api/budgets/evaluate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        report,
        budget: { totalRawBytes: 1000 },
      }),
    });
    expect(evalRes.status).toBe(200);
    const evaluation = await evalRes.json();
    expect(evaluation.overallStatus).toBe('FAIL');
    expect(evaluation.failedCount).toBe(1);
    expect(evaluation.unconfiguredCount).toBe(5);
  });
});
