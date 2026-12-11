import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createMockSupabase } from './setup/mockSupabase.js';

describe('Phase 8 — Privacy, Authorization Boundaries & Security Hardening', () => {
  let app;
  let mockSupabase;
  let coupleToken;
  let wedding;
  let gift;
  let guest1Agent;
  let guest2Agent;
  let guest1ReservationId;
  let guest1SuggestionId;

  beforeEach(async () => {
    mockSupabase = createMockSupabase();
    app = createApp({ supabase: mockSupabase, disableRateLimit: true });

    const reg = await request(app).post('/api/auth/register').send({
      fullName: 'Aarav Sharma',
      email: 'aarav@example.com',
      password: 'Password123'
    });
    coupleToken = reg.body.session.accessToken;

    const weddingRes = await request(app)
      .post('/api/weddings')
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({
        weddingName: 'Aarav & Meera',
        partner1Name: 'Aarav',
        partner2Name: 'Meera',
        weddingDate: '2026-12-20',
        weddingLocation: 'Jaipur'
      });
    wedding = weddingRes.body.wedding;

    const giftRes = await request(app)
      .post(`/api/weddings/${wedding.id}/gifts`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({
        name: 'Dyson Airwrap',
        category: 'Personal accessories',
        estimatedPrice: 44900
      });
    gift = giftRes.body.gift;

    guest1Agent = request.agent(app);
    await guest1Agent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({
        name: 'SecretGuest Alpha',
        phone: '9876543210',
        email: 'alpha.secret@example.com'
      });

    guest2Agent = request.agent(app);
    await guest2Agent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({
        name: 'Observer Beta',
        phone: '9123456789',
        email: 'beta@example.com'
      });

    const reserveRes = await guest1Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    guest1ReservationId = reserveRes.body.reservation.id;

    const sugRes = await guest1Agent
      .post(`/api/weddings/${wedding.id}/suggestions`)
      .send({ giftName: 'Crystal Decanter', category: 'Kitchenware' });
    guest1SuggestionId = sugRes.body.suggestion.id;
  });

  it('reveals guest identity & contact to couple while scrubbing all PII from other guests', async () => {
    // Couple sees full guest identity across gifts, reservations, suggestions, and guest list
    const coupleGifts = await request(app)
      .get(`/api/weddings/${wedding.id}/gifts`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(
      coupleGifts.body.gifts[0].activeReservation.guest.name,
      'SecretGuest Alpha'
    );
    assert.equal(
      coupleGifts.body.gifts[0].activeReservation.guest.phone,
      '+919876543210'
    );
    assert.equal(
      coupleGifts.body.gifts[0].activeReservation.guest.email,
      'alpha.secret@example.com'
    );

    const coupleReservations = await request(app)
      .get(`/api/weddings/${wedding.id}/reservations`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(
      coupleReservations.body.reservations[0].guest.name,
      'SecretGuest Alpha'
    );

    const coupleSuggestions = await request(app)
      .get(`/api/weddings/${wedding.id}/suggestions`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(
      coupleSuggestions.body.suggestions[0].guest.name,
      'SecretGuest Alpha'
    );

    // Guest 2 inspects gifts, gift detail, reservations, and suggestions -> ZERO Alpha PII
    const g2Gifts = await guest2Agent.get(`/api/weddings/${wedding.id}/gifts`);
    const g2GiftDetail = await guest2Agent.get(`/api/gifts/${gift.id}`);
    const g2Reservations = await guest2Agent.get(
      `/api/weddings/${wedding.id}/reservations`
    );
    const g2Suggestions = await guest2Agent.get(
      `/api/weddings/${wedding.id}/suggestions`
    );

    const serializedResponses = JSON.stringify([
      g2Gifts.body,
      g2GiftDetail.body,
      g2Reservations.body,
      g2Suggestions.body
    ]);

    assert.equal(serializedResponses.includes('SecretGuest Alpha'), false);
    assert.equal(serializedResponses.includes('9876543210'), false);
    assert.equal(serializedResponses.includes('alpha.secret@example.com'), false);
    assert.equal(serializedResponses.includes(guest1ReservationId), false);
    assert.equal(serializedResponses.includes(guest1SuggestionId), false);
  });

  it('blocks guests from every couple management endpoint with 403 FORBIDDEN', async () => {
    const coupleEndpoints = [
      ['post', '/api/weddings', { weddingName: 'X' }],
      ['get', '/api/weddings'],
      ['put', `/api/weddings/${wedding.id}`, { weddingLocation: 'Goa' }],
      ['delete', `/api/weddings/${wedding.id}`],
      ['get', `/api/weddings/${wedding.id}/dashboard`],
      ['post', `/api/weddings/${wedding.id}/invitations`, { action: 'regenerate' }],
      ['post', `/api/weddings/${wedding.id}/partner-invitations`, {}],
      ['get', `/api/weddings/${wedding.id}/guests`],
      ['post', `/api/weddings/${wedding.id}/gifts`, { name: 'X', category: 'Other' }],
      ['put', `/api/gifts/${gift.id}`, { name: 'Y' }],
      ['delete', `/api/gifts/${gift.id}`],
      ['patch', `/api/gifts/${gift.id}/receive`],
      ['post', `/api/reservations/${guest1ReservationId}/reset`, {}],
      ['post', `/api/suggestions/${guest1SuggestionId}/approve`, {}],
      ['post', `/api/suggestions/${guest1SuggestionId}/reject`, {}]
    ];

    for (const [method, path, body] of coupleEndpoints) {
      const req = guest1Agent[method](path);
      if (body) req.send(body);
      const res = await req;
      assert.equal(
        res.status,
        403,
        `Expected 403 for guest calling ${method.toUpperCase()} ${path}, got ${res.status}`
      );
    }
  });

  it('enforces CORS allowlist and invitation brute-force rate limiting', async () => {
    const limitedApp = createApp({ supabase: mockSupabase, disableRateLimit: false });

    const disallowedCors = await request(limitedApp)
      .get('/api/health')
      .set('Origin', 'https://malicious.example.com');
    assert.equal(disallowedCors.status, 403);

    // Trigger invitationLimiter (max 25 per 15 min)
    let gotRateLimited = false;
    for (let i = 0; i < 30; i += 1) {
      const res = await request(limitedApp).get('/api/invitations/invalidcode99');
      if (res.status === 429) {
        gotRateLimited = true;
        assert.equal(res.body.error.code, 'RATE_LIMITED');
        break;
      }
    }
    assert.equal(gotRateLimited, true);
  });
});
