import test from 'node:test';
import assert from 'node:assert/strict';
import app from './app';

test('Helmet CSP allows https, data, and blob images for backend-served admin SPA', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());

  const { port } = server.address() as { port: number };
  const res = await fetch(`http://127.0.0.1:${port}/`);
  assert.equal(res.status, 200);

  const csp = res.headers.get('content-security-policy') || '';
  assert.match(csp, /img-src [^;]*'self'[^;]*data:[^;]*blob:[^;]*https:/);
});
