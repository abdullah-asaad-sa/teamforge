# Load Testing Report
## Environment
- Hardware: Linux x86_64 VM, 2 vCPUs, 7.8 GiB RAM
- Services: Single Node.js v18.20.4 API process (`apps/api/dist/src/main.js`), PostgreSQL 15.20, Redis 7.0.15
## Live Benchmark Results (`node scripts/verify-and-bench.mjs`)
- Workload: 25 concurrent virtual users x 12 mixed authenticated requests (`/workspaces`, `/projects/:id/board`, `/workspaces/:id/analytics`) = **300 requests**
- Duration: **1,182 ms**
- Throughput: **253.8 req/s**
- Error Rate: **0.00%** (0 failures)
- Latency: **p50 = 95.7 ms**, **p95 = 142.7 ms**, **p99 = 168.6 ms**
## k6 Progressive Script (100 / 250 / 500 VUs)
Authored in `infrastructure/scripts/load-test.js` for execution on dedicated staging infrastructure (`k6` binary is not installed in this VM).
