import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 100 },
    { duration: '30s', target: 250 },
    { duration: '30s', target: 500 },
    { duration: '20s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

const BASE = __ENV.API_URL || 'http://127.0.0.1:4000/api/v1';

export function setup() {
  const loginRes = http.post(
    `${BASE}/auth/login`,
    JSON.stringify({ email: __ENV.LOAD_EMAIL || 'admin@teamforge.dev', password: __ENV.LOAD_PASSWORD || 'TeamForge123!' }),
    { headers: { 'Content-Type': 'application/json' } },
  );
  const body = loginRes.json();
  const wsRes = http.get(`${BASE}/workspaces`, { headers: { Authorization: `Bearer ${body.accessToken}` } });
  const workspaceId = wsRes.json()[0]?.id;
  const projRes = http.get(`${BASE}/workspaces/${workspaceId}/projects`, {
    headers: { Authorization: `Bearer ${body.accessToken}` },
  });
  const projectId = projRes.json()[0]?.id;
  return { token: body.accessToken, workspaceId, projectId };
}

export default function (data) {
  const headers = { Authorization: `Bearer ${data.token}`, 'Content-Type': 'application/json' };

  const ws = http.get(`${BASE}/workspaces`, { headers });
  check(ws, { 'workspaces 200': (r) => r.status === 200 });

  const board = http.get(`${BASE}/projects/${data.projectId}/board`, { headers });
  check(board, { 'board 200': (r) => r.status === 200 });

  const analytics = http.get(`${BASE}/workspaces/${data.workspaceId}/analytics`, { headers });
  check(analytics, { 'analytics 200': (r) => r.status === 200 });

  sleep(0.5);
}
