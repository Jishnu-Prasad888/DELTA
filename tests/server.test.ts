import assert from 'node:assert/strict';
import test from 'node:test';

// @ts-expect-error plain JS module
import { createServer } from '../server/server.mjs';

async function start() {
  const server = createServer({ database: ':memory:' });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;

  /** A browser-like client that keeps its session cookie. */
  const client = () => {
    let cookie = '';
    return async (path: string, method = 'GET', body?: unknown, headers: Record<string, string> = {}) => {
      const res = await fetch(base + path, {
        method,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), cookie, ...headers },
        body: body ? JSON.stringify(body) : undefined,
      });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      return { status: res.status, body: (await res.json()) as any, setCookie: set };
    };
  };
  return { server, client };
}

test('register, save, reload and sign out', async (t) => {
  const { server, client } = await start();
  t.after(() => server.close());
  const ada = client();

  const reg = await ada('/api/auth/register', 'POST', { username: 'Ada', password: 'correct horse' });
  assert.equal(reg.status, 201);
  assert.match(reg.setCookie!, /HttpOnly; SameSite=Strict/);
  assert.equal((await ada('/api/auth/me')).body.user.username, 'ada');

  assert.equal((await ada('/api/projects/p1', 'PUT', { name: 'Adder', data: { a: 1 } })).status, 200);
  assert.equal((await ada('/api/projects/p1')).body.data.a, 1);
  assert.deepEqual((await ada('/api/projects')).body.map((p: any) => p.name), ['Adder']);

  await ada('/api/auth/logout', 'POST', {});
  assert.equal((await ada('/api/projects')).status, 401);
  const bad = await ada('/api/auth/login', 'POST', { username: 'ada', password: 'wrong password' });
  assert.equal(bad.status, 401);
  assert.equal((await ada('/api/auth/login', 'POST', { username: 'ada', password: 'correct horse' })).status, 200);
  assert.equal((await ada('/api/projects/p1')).status, 200);
});

test('one account cannot reach another account’s work', async (t) => {
  const { server, client } = await start();
  t.after(() => server.close());
  const ada = client();
  const bob = client();
  await ada('/api/auth/register', 'POST', { username: 'ada', password: 'password-ada' });
  await bob('/api/auth/register', 'POST', { username: 'bob', password: 'password-bob' });
  await ada('/api/conversations/c1', 'PUT', { name: 'private', data: { messages: [] } });

  assert.equal((await bob('/api/conversations/c1')).status, 404);
  assert.deepEqual((await bob('/api/conversations')).body, []);
  await bob('/api/conversations/c1', 'DELETE');
  assert.equal((await ada('/api/conversations/c1')).status, 200);
});

test('rejects weak, duplicate and cross-site requests', async (t) => {
  const { server, client } = await start();
  t.after(() => server.close());
  const c = client();
  const creds = { username: 'eve', password: 'password-eve' };
  assert.equal((await c('/api/auth/register', 'POST', { username: 'eve', password: 'short' })).status, 400);
  assert.equal((await c('/api/auth/register', 'POST', creds, { origin: 'https://evil.example' })).status, 403);
  assert.equal((await c('/api/auth/register', 'POST', creds)).status, 201);
  assert.equal((await c('/api/auth/register', 'POST', creds)).status, 409);
  assert.equal((await c('/api/projects/../x', 'PUT', { name: 'n', data: 1 })).status, 404);
  assert.equal((await c('/api/secrets')).status, 404);
});
