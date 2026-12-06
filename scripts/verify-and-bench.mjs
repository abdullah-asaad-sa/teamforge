import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';

const env = {
  ...process.env,
  DATABASE_URL: 'postgresql://teamforge:teamforge_dev_pass@127.0.0.1:5432/teamforge?schema=public',
  REDIS_HOST: '127.0.0.1',
  REDIS_PORT: '6379',
  API_PORT: '4000',
  NODE_ENV: 'test',
};

const apiProc = spawn('node', ['apps/api/dist/src/main.js'], { env, stdio: 'pipe' });
const workerProc = spawn('node', ['apps/worker/dist/main.js'], { env, stdio: 'pipe' });

let workerOut = '';
workerProc.stdout.on('data', (d) => (workerOut += d.toString()));

async function waitReady() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch('http://127.0.0.1:4000/api/v1/health/ready');
      if (r.ok) return await r.json();
    } catch {
      // retry
    }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error('API failed to become ready');
}

try {
  const ready = await waitReady();
  console.log('HEALTH_READY:', JSON.stringify(ready));

  // Export OpenAPI spec
  const specRes = await fetch('http://127.0.0.1:4000/api/docs-json');
  const specText = await specRes.text();
  fs.mkdirSync(path.resolve('docs/api'), { recursive: true });
  fs.writeFileSync(path.resolve('docs/api/openapi.json'), specText);
  console.log('OPENAPI_BYTES:', specText.length);

  // Live concurrent benchmark
  const base = 'http://127.0.0.1:4000/api/v1';
  const loginRes = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'admin@teamforge.dev', password: 'TeamForge123!' }),
  });
  const { accessToken } = await loginRes.json();
  const headers = { Authorization: `Bearer ${accessToken}` };
  const workspaces = await (await fetch(`${base}/workspaces`, { headers })).json();
  const wsId = workspaces[0].id;
  const projects = await (await fetch(`${base}/workspaces/${wsId}/projects`, { headers })).json();
  const projectId = projects[0].id;

  const endpoints = [
    `${base}/workspaces`,
    `${base}/projects/${projectId}/board`,
    `${base}/workspaces/${wsId}/analytics`,
  ];

  const latencies = [];
  let errors = 0;
  const startAll = Date.now();
  const concurrency = 25;
  const iterations = 12;

  await Promise.all(
    Array.from({ length: concurrency }, async (_, w) => {
      for (let i = 0; i < iterations; i++) {
        const url = endpoints[(w + i) % endpoints.length];
        const t0 = performance.now();
        try {
          const r = await fetch(url, { headers });
          if (!r.ok) errors++;
          await r.text();
        } catch {
          errors++;
        }
        latencies.push(performance.now() - t0);
      }
    }),
  );

  const totalMs = Date.now() - startAll;
  latencies.sort((a, b) => a - b);
  const pct = (p) => Number(latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))].toFixed(1));
  console.log('BENCHMARK:', JSON.stringify({
    totalRequests: latencies.length,
    concurrency,
    durationMs: totalMs,
    rps: Number(((latencies.length / totalMs) * 1000).toFixed(1)),
    errorCount: errors,
    errorRatePct: Number(((errors / latencies.length) * 100).toFixed(2)),
    p50Ms: pct(50),
    p95Ms: pct(95),
    p99Ms: pct(99),
  }));
  console.log('WORKER_READY:', workerOut.trim().split('\n')[0] || 'started');
} finally {
  apiProc.kill('SIGTERM');
  workerProc.kill('SIGTERM');
}
