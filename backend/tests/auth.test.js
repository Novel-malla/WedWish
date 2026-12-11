import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createMockSupabase } from './setup/mockSupabase.js';

describe('Phase 1 — Foundation & Couple Authentication', () => {
  let app;
  let mockSupabase;

  beforeEach(() => {
    mockSupabase = createMockSupabase();
    app = createApp({ supabase: mockSupabase, disableRateLimit: true });
  });

  it('GET /api/health returns service status', async () => {
    const res = await request(app).get('/api/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.service, 'wedwish-api');
  });

  it('registers a new couple user and normalizes Indian 10-digit phone to +91', async () => {
    const res = await request(app).post('/api/auth/register').send({
      fullName: 'Meera Kapoor',
      email: 'Meera@Example.com',
      phone: '9876543210',
      password: 'Password123'
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.user.email, 'meera@example.com');
    assert.equal(res.body.user.full_name, 'Meera Kapoor');
    assert.equal(res.body.user.phone, '+919876543210');
    assert.ok(res.body.session.accessToken);
    assert.ok(res.body.session.refreshToken);
  });

  it('rejects duplicate registration with 409 CONFLICT', async () => {
    await request(app).post('/api/auth/register').send({
      fullName: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'Password123'
    });

    const dup = await request(app).post('/api/auth/register').send({
      fullName: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'Password123'
    });

    assert.equal(dup.status, 409);
    assert.equal(dup.body.error.code, 'CONFLICT');
  });

  it('validates email, password strength, and Indian phone numbers', async () => {
    const badEmail = await request(app).post('/api/auth/register').send({
      fullName: 'Test User',
      email: 'not-an-email',
      password: 'Password123'
    });
    assert.equal(badEmail.status, 400);
    assert.equal(badEmail.body.error.code, 'VALIDATION_ERROR');

    const weakPwd = await request(app).post('/api/auth/register').send({
      fullName: 'Test User',
      email: 'test@example.com',
      password: 'password'
    });
    assert.equal(weakPwd.status, 400);

    const badPhone = await request(app).post('/api/auth/register').send({
      fullName: 'Test User',
      email: 'test@example.com',
      phone: '12345',
      password: 'Password123'
    });
    assert.equal(badPhone.status, 400);
  });

  it('logs in with valid credentials and rejects invalid credentials', async () => {
    await request(app).post('/api/auth/register').send({
      fullName: 'Riya Verma',
      email: 'riya@example.com',
      password: 'Password123'
    });

    const okLogin = await request(app).post('/api/auth/login').send({
      email: 'riya@example.com',
      password: 'Password123'
    });
    assert.equal(okLogin.status, 200);
    assert.ok(okLogin.body.session.accessToken);
    assert.equal(okLogin.body.user.email, 'riya@example.com');

    const badLogin = await request(app).post('/api/auth/login').send({
      email: 'riya@example.com',
      password: 'WrongPassword1'
    });
    assert.equal(badLogin.status, 401);
    assert.equal(badLogin.body.error.code, 'UNAUTHORIZED');
  });

  it('protects /api/auth/me and returns couple profile + weddingsCount for valid JWT', async () => {
    const unauth = await request(app).get('/api/auth/me');
    assert.equal(unauth.status, 401);

    const invalid = await request(app)
      .get('/api/auth/me')
      .set('Authorization', 'Bearer invalid-token');
    assert.equal(invalid.status, 401);

    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Kabir Mehta',
      email: 'kabir@example.com',
      password: 'Password123'
    });

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${reg.body.session.accessToken}`);
    assert.equal(meRes.status, 200);
    assert.equal(meRes.body.user.email, 'kabir@example.com');
    assert.equal(meRes.body.weddingsCount, 0);
  });

  it('refreshes access token and invalidates token on logout', async () => {
    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Ananya Nair',
      email: 'ananya@example.com',
      password: 'Password123'
    });

    const refreshRes = await request(app).post('/api/auth/refresh').send({
      refreshToken: reg.body.session.refreshToken
    });
    assert.equal(refreshRes.status, 200);
    assert.ok(refreshRes.body.session.accessToken);

    const badRefresh = await request(app).post('/api/auth/refresh').send({
      refreshToken: 'bogus-token'
    });
    assert.equal(badRefresh.status, 401);

    const newToken = refreshRes.body.session.accessToken;
    const logoutRes = await request(app)
      .post('/api/auth/logout')
      .set('Authorization', `Bearer ${newToken}`);
    assert.equal(logoutRes.status, 200);

    const afterLogout = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${newToken}`);
    assert.equal(afterLogout.status, 401);
  });

  it('returns structured 404 for unknown routes', async () => {
    const res = await request(app).get('/api/does-not-exist');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
  });
});
