import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { hashToken } from '../src/utils/crypto.js';
import { createMockSupabase } from './setup/mockSupabase.js';

describe('Phase 2 — Guest Access, Invitations & Session Security', () => {
  let app;
  let mockSupabase;
  let ownerId;
  let weddingA;
  let weddingB;
  let inviteCodeA;
  let inviteCodeB;

  beforeEach(() => {
    mockSupabase = createMockSupabase();
    app = createApp({ supabase: mockSupabase, disableRateLimit: true });

    ownerId = crypto.randomUUID();
    const ownerMemberIdA = crypto.randomUUID();
    const ownerMemberIdB = crypto.randomUUID();
    weddingA = {
      id: crypto.randomUUID(),
      wedding_name: 'Aarav & Meera',
      partner_1_name: 'Aarav',
      partner_2_name: 'Meera',
      wedding_date: '2026-12-20',
      wedding_location: 'Jaipur, Rajasthan',
      description: 'Join us in celebrating!',
      cover_image_url: null,
      invitation_code: 'aaravmeera26',
      invitations_enabled: true,
      reservation_expiry_days: 7,
      currency: 'INR',
      timezone: 'Asia/Kolkata',
      created_by: ownerId,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString()
    };
    weddingB = {
      ...weddingA,
      id: crypto.randomUUID(),
      wedding_name: 'Vikram & Tara',
      partner_1_name: 'Vikram',
      partner_2_name: 'Tara',
      wedding_location: 'Udaipur, Rajasthan',
      invitation_code: 'vikramtara26'
    };

    inviteCodeA = weddingA.invitation_code;
    inviteCodeB = weddingB.invitation_code;

    mockSupabase.tables.weddings.push(weddingA, weddingB);
    mockSupabase.tables.wedding_members.push(
      {
        id: ownerMemberIdA,
        wedding_id: weddingA.id,
        role: 'OWNER',
        user_id: ownerId,
        guest_session_id: null,
        status: 'ACTIVE'
      },
      {
        id: ownerMemberIdB,
        wedding_id: weddingB.id,
        role: 'OWNER',
        user_id: ownerId,
        guest_session_id: null,
        status: 'ACTIVE'
      }
    );
    mockSupabase.tables.invitations.push(
      {
        id: crypto.randomUUID(),
        wedding_id: weddingA.id,
        invite_type: 'GUEST',
        code: inviteCodeA,
        is_active: true,
        expires_at: null,
        created_by: ownerId
      },
      {
        id: crypto.randomUUID(),
        wedding_id: weddingB.id,
        invite_type: 'GUEST',
        code: inviteCodeB,
        is_active: true,
        expires_at: null,
        created_by: ownerId
      }
    );
  });

  it('previews public wedding details for valid invitation and returns 404 for invalid code', async () => {
    const validRes = await request(app).get(`/api/invitations/${inviteCodeA}`);
    assert.equal(validRes.status, 200);
    assert.equal(validRes.body.inviteType, 'GUEST');
    assert.equal(validRes.body.wedding.weddingName, 'Aarav & Meera');
    assert.equal(validRes.body.alreadyJoined, false);

    const badRes = await request(app).get('/api/invitations/nonexistentcode99');
    assert.equal(badRes.status, 404);
    assert.equal(badRes.body.error.code, 'NOT_FOUND');
  });

  it('joins wedding without account, hashes session token in DB, sets HttpOnly cookie, and notifies couple', async () => {
    const joinRes = await request(app).post(`/api/invitations/${inviteCodeA}/join`).send({
      name: 'Rohan Deshmukh',
      phone: '9876543210',
      email: 'Rohan@Example.com'
    });

    assert.equal(joinRes.status, 201);
    assert.equal(joinRes.body.wedding.id, weddingA.id);
    assert.equal(joinRes.body.member.guestName, 'Rohan Deshmukh');
    assert.equal(joinRes.body.member.guestPhone, '+919876543210');
    assert.equal(joinRes.body.member.guestEmail, 'rohan@example.com');

    // Cookie verification
    const setCookieHeader = joinRes.headers['set-cookie']?.[0] || '';
    assert.ok(setCookieHeader.includes('ww_guest_session='));
    assert.ok(setCookieHeader.includes('HttpOnly'));

    const rawToken = setCookieHeader.match(/ww_guest_session=([^;]+)/)[1];
    assert.equal(mockSupabase.tables.guest_sessions.length, 1);
    const storedSession = mockSupabase.tables.guest_sessions[0];
    assert.notEqual(storedSession.token_hash, rawToken);
    assert.equal(storedSession.token_hash, hashToken(rawToken));

    // Couple owner received GUEST_JOINED notification
    assert.equal(mockSupabase.tables.notifications.length, 1);
    assert.equal(mockSupabase.tables.notifications[0].type, 'GUEST_JOINED');
  });

  it('persists guest session across requests and isolates access strictly to joined weddings', async () => {
    const agent = request.agent(app);

    const joinA = await agent.post(`/api/invitations/${inviteCodeA}/join`).send({
      name: 'Priya Nair'
    });
    assert.equal(joinA.status, 201);

    // Session endpoint returns joined wedding A
    const sessionRes = await agent.get('/api/guest/session');
    assert.equal(sessionRes.status, 200);
    assert.equal(sessionRes.body.guest.displayName, 'Priya Nair');
    assert.equal(sessionRes.body.joinedWeddings.length, 1);
    assert.equal(sessionRes.body.joinedWeddings[0].wedding.id, weddingA.id);

    // Can access Wedding A
    const accessA = await agent.get(`/api/weddings/${weddingA.id}`);
    assert.equal(accessA.status, 200);
    assert.equal(accessA.body.role, 'GUEST');
    assert.equal(accessA.body.wedding.id, weddingA.id);

    // Cannot access Wedding B (not joined)
    const accessB = await agent.get(`/api/weddings/${weddingB.id}`);
    assert.equal(accessB.status, 403);
    assert.equal(accessB.body.error.code, 'FORBIDDEN');

    // Previewing invite A again reports alreadyJoined: true
    const previewA = await agent.get(`/api/invitations/${inviteCodeA}`);
    assert.equal(previewA.status, 200);
    assert.equal(previewA.body.alreadyJoined, true);
  });

  it('allows joining multiple weddings under one guest session cookie', async () => {
    const agent = request.agent(app);

    await agent.post(`/api/invitations/${inviteCodeA}/join`).send({ name: 'Dev Patel' });
    const joinB = await agent
      .post(`/api/invitations/${inviteCodeB}/join`)
      .send({ name: 'Dev Patel' });
    assert.equal(joinB.status, 201);

    const sessionRes = await agent.get('/api/guest/session');
    assert.equal(sessionRes.status, 200);
    assert.equal(sessionRes.body.joinedWeddings.length, 2);
  });

  it('rejects expired guest sessions and revoked guest sessions', async () => {
    const agent = request.agent(app);
    await agent.post(`/api/invitations/${inviteCodeA}/join`).send({ name: 'Karan Johar' });

    // Force session expiration in DB
    mockSupabase.tables.guest_sessions[0].expires_at = new Date(Date.now() - 60_000).toISOString();

    const expiredSession = await agent.get('/api/guest/session');
    assert.equal(expiredSession.status, 401);

    const expiredWeddingAccess = await agent.get(`/api/weddings/${weddingA.id}`);
    assert.equal(expiredWeddingAccess.status, 401);

    // Restore expiry and test explicit logout revocation
    mockSupabase.tables.guest_sessions[0].expires_at = new Date(
      Date.now() + 86_400_000
    ).toISOString();

    const logoutRes = await agent.post('/api/guest/logout');
    assert.equal(logoutRes.status, 200);
    assert.ok(mockSupabase.tables.guest_sessions[0].revoked_at);

    const afterLogout = await agent.get('/api/guest/session');
    assert.equal(afterLogout.status, 401);
  });

  it('blocks removed guests and blocks disabled invitations', async () => {
    const agent = request.agent(app);
    await agent.post(`/api/invitations/${inviteCodeA}/join`).send({ name: 'Sneha Gupta' });

    // Simulate couple removing the guest from wedding A
    const guestMembership = mockSupabase.tables.wedding_members.find(
      (m) => m.wedding_id === weddingA.id && m.role === 'GUEST'
    );
    guestMembership.status = 'REMOVED';

    const deniedAccess = await agent.get(`/api/weddings/${weddingA.id}`);
    assert.equal(deniedAccess.status, 403);

    // Removed guest cannot re-join via the same session
    const rejoinDenied = await agent
      .post(`/api/invitations/${inviteCodeA}/join`)
      .send({ name: 'Sneha Gupta' });
    assert.equal(rejoinDenied.status, 403);

    // Disabled invitations block new joins
    weddingB.invitations_enabled = false;
    const pausedRes = await request(app)
      .post(`/api/invitations/${inviteCodeB}/join`)
      .send({ name: 'New Guest' });
    assert.equal(pausedRes.status, 403);
  });

  it('blocks CSRF cross-origin cookie mutations', async () => {
    const agent = request.agent(app);
    await agent.post(`/api/invitations/${inviteCodeA}/join`).send({ name: 'Anjali Rao' });

    const csrfRes = await agent
      .post('/api/guest/logout')
      .set('Origin', 'https://evil-site.example.com');
    assert.equal(csrfRes.status, 403);
    assert.equal(csrfRes.body.error.code, 'FORBIDDEN');
  });
});
