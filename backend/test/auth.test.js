// Run with: npm test  (no database needed)
const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const express = require('express');
const cookieParser = require('cookie-parser');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const SECRET = 'a-test-secret-that-is-long-enough-for-hs256-0123456789';
const PASSWORD = 'correct horse battery staple';
process.env.JWT_SECRET = SECRET;
process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);
delete process.env.ADMIN_PASSWORD;
delete process.env.CORS_ORIGIN;

const { validateSecurityConfig } = require('../utils/securityConfig');

let server;
let base;

before(async () => {
  const app = express();
  app.use(cookieParser());
  app.use(express.json());
  app.use('/api/auth', require('../routes/auth'));
  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
});

const me = (headers = {}) => fetch(`${base}/api/auth/me`, { headers });
const login = (body) => fetch(`${base}/api/auth/login`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

describe('GET /api/auth/me (the server decides who is logged in)', () => {
  it('says no without a session', async () => {
    assert.equal((await me()).status, 401);
  });

  it('ignores a browser-side flag; only a real cookie counts', async () => {
    // What someone gets by typing sessionStorage.setItem('adminAuth','true')
    assert.equal((await me({ Cookie: 'adminAuth=true' })).status, 401);
  });

  it('rejects a token signed with a different secret', async () => {
    const forged = jwt.sign({ role: 'admin' }, 'your_secure_jwt_secret_key', { algorithm: 'HS256' });
    assert.equal((await me({ Cookie: `adminToken=${forged}` })).status, 401);
  });

  it('rejects an unsigned (alg: none) token', async () => {
    const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
    const none = `${b64({ alg: 'none', typ: 'JWT' })}.${b64({ role: 'admin' })}.`;
    assert.equal((await me({ Authorization: `Bearer ${none}` })).status, 401);
  });

  it('rejects a correctly signed token that is not an admin session', async () => {
    const other = jwt.sign({ role: 'viewer' }, SECRET, { algorithm: 'HS256' });
    assert.equal((await me({ Authorization: `Bearer ${other}` })).status, 401);
    const noRole = jwt.sign({}, SECRET, { algorithm: 'HS256' });
    assert.equal((await me({ Authorization: `Bearer ${noRole}` })).status, 401);
  });

  it('rejects an expired admin token', async () => {
    const old = jwt.sign({ role: 'admin' }, SECRET, { algorithm: 'HS256', expiresIn: -10 });
    assert.equal((await me({ Authorization: `Bearer ${old}` })).status, 401);
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with the right password, via an HttpOnly cookie, and never returns the token in the body', async () => {
    const res = await login({ password: PASSWORD });
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { success: true });

    const cookie = res.headers.get('set-cookie');
    assert.match(cookie, /^adminToken=/);
    assert.match(cookie, /HttpOnly/i);

    const session = cookie.split(';')[0];
    assert.equal((await me({ Cookie: session })).status, 200);
  });

  it('issues a session that expires within a working day', async () => {
    const res = await login({ password: PASSWORD });
    const token = res.headers.get('set-cookie').split(';')[0].replace('adminToken=', '');
    const { iat, exp } = jwt.verify(token, SECRET);
    assert.ok(exp - iat <= 8 * 60 * 60);
  });

  // The limiter allows 5 wrong attempts per IP; these four stay under it.
  it('refuses a wrong password', async () => {
    assert.equal((await login({ password: 'nope' })).status, 401);
  });

  it('refuses a missing password', async () => {
    assert.equal((await login({})).status, 400);
  });

  it('refuses a non-string password (JSON can send objects and numbers)', async () => {
    assert.equal((await login({ password: { $ne: '' } })).status, 400);
    assert.equal((await login({ password: 12345 })).status, 400);
  });
});

describe('validateSecurityConfig (production start-up checks)', () => {
  const goodHash = bcrypt.hashSync('x', 4);
  const good = {
    JWT_SECRET: 'f3a9c1d27be84a60b5d1e90c7a2f4b86d0c35e17a9b2468cd0ef1357',
    ADMIN_PASSWORD_HASH: goodHash,
  };

  it('accepts a strong configuration', () => {
    assert.deepEqual(validateSecurityConfig(good), []);
  });

  it('rejects the placeholder JWT secret from the README', () => {
    const problems = validateSecurityConfig({ ...good, JWT_SECRET: 'your_secure_jwt_secret_key' });
    assert.equal(problems.length, 1);
  });

  it('rejects a short or missing JWT secret', () => {
    assert.equal(validateSecurityConfig({ ...good, JWT_SECRET: 'short' }).length, 1);
    assert.equal(validateSecurityConfig({ ...good, JWT_SECRET: undefined }).length, 1);
  });

  it('rejects a long secret that still contains placeholder text', () => {
    const problems = validateSecurityConfig({ ...good, JWT_SECRET: 'fallback_secret_do_not_use_in_prod' });
    assert.equal(problems.length, 1);
  });

  it('rejects a missing, placeholder or mangled password hash', () => {
    assert.equal(validateSecurityConfig({ ...good, ADMIN_PASSWORD_HASH: undefined }).length, 1);
    assert.equal(validateSecurityConfig({ ...good, ADMIN_PASSWORD_HASH: 'your_secure_bcrypt_hash' }).length, 1);
    assert.equal(validateSecurityConfig({ ...good, ADMIN_PASSWORD_HASH: goodHash.replace(/\$/g, '') }).length, 1);
  });

  it('rejects a plaintext ADMIN_PASSWORD alongside the hash', () => {
    assert.equal(validateSecurityConfig({ ...good, ADMIN_PASSWORD: 'admin123' }).length, 1);
  });
});
