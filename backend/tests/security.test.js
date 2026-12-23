import { spawn } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, inject, it } from 'vitest';
import { api, baseUrl, createUser, getUser } from './helpers.js';

const backend = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const topUp = (cookie, headers, body) =>
  fetch(`${baseUrl()}/api/user/add-points`, { method: 'PUT', headers: { Cookie: cookie, ...headers }, body });

describe('requests from another site', () => {
  it('are refused even with a valid cookie', async () => {
    const user = await createUser();
    const res = await topUp(user.cookie, { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
      JSON.stringify({ bkashNumber: '01700000000', amount: 100 }));
    expect(res.status).toBe(403);
    expect((await getUser(user.email)).points).toBe(0);
  });

  it('cannot use a plain HTML form', async () => {
    const user = await createUser();
    await topUp(user.cookie, { 'Content-Type': 'application/x-www-form-urlencoded' }, 'bkashNumber=01700000000&amount=100');
    expect((await getUser(user.email)).points).toBe(0);
  });

  it('are allowed from the site itself', async () => {
    const user = await createUser();
    for (const Origin of ['http://localhost:5173', baseUrl()]) {
      const res = await topUp(user.cookie, { Origin, 'Content-Type': 'application/json' },
        JSON.stringify({ bkashNumber: '01700000000', amount: 100 }));
      expect(res.status).toBe(200);
    }
  });

  it('do not carry the login cookie in production', async () => {
    const user = await createUser();
    const server = spawn(process.execPath, ['server.js'], {
      cwd: backend,
      env: { ...process.env, MONGODB_URI: inject('mongoUri'), JWT_SECRET: 'test-secret-for-vitest-only', NODE_ENV: 'production', PORT: '4101' },
      stdio: 'ignore',
    });
    try {
      let res;
      for (let i = 0; i < 60 && !res; i++) {
        res = await fetch('http://localhost:4101/api/auth/login', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: user.email, password: user.password }),
        }).catch(() => new Promise((r) => setTimeout(r, 250)));
      }
      const cookie = res.headers.get('set-cookie');
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Secure/i);
    } finally {
      server.kill();
    }
  });
});

describe('guessing passwords', () => {
  it('gets five tries even when they are sent together', async () => {
    const user = await createUser();
    const tries = await Promise.all(Array.from({ length: 20 }, () =>
      api('POST', '/api/auth/login', { body: { email: user.email, password: 'wrong-password' } })));
    expect(tries.filter((r) => r.status !== 429)).toHaveLength(5);
  });

  it('does not take a database query as the email', async () => {
    const user = await createUser();
    const res = await api('POST', '/api/auth/login', { body: { email: { $eq: user.email }, password: user.password } });
    expect(res.body.success).toBe(false);
    expect(res.cookie).toBe('');
  });
});

it('sends security headers', async () => {
  const res = await fetch(`${baseUrl()}/api/stats`);
  expect(res.headers.get('x-content-type-options')).toBe('nosniff');
  expect(res.headers.get('x-frame-options')).toBe('DENY');
  expect(res.headers.get('x-powered-by')).toBeNull();
});
