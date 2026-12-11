import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createMockSupabase } from './setup/mockSupabase.js';

describe('Phase 5 — Atomic Reservations, Concurrency, Lifecycle & Expiry', () => {
  let app;
  let mockSupabase;
  let coupleToken;
  let wedding;
  let gift;
  let guest1Agent;
  let guest2Agent;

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
        weddingLocation: 'Jaipur',
        reservationExpiryDays: 5
      });
    wedding = weddingRes.body.wedding;

    const giftRes = await request(app)
      .post(`/api/weddings/${wedding.id}/gifts`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({
        name: 'KitchenAid Stand Mixer',
        category: 'Kitchen appliances',
        estimatedPrice: 45000,
        priority: 'HIGH'
      });
    gift = giftRes.body.gift;

    guest1Agent = request.agent(app);
    await guest1Agent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({ name: 'Rohan Guest', phone: '9876543210' });

    guest2Agent = request.agent(app);
    await guest2Agent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({ name: 'Priya Guest', email: 'priya@example.com' });
  });

  it('requires identity visibility confirmation and reserves gift atomically', async () => {
    const missingConfirm = await guest1Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({});
    assert.equal(missingConfirm.status, 400);

    const res = await guest1Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });

    assert.equal(res.status, 201);
    assert.equal(res.body.gift.status, 'RESERVED');
    assert.equal(res.body.gift.isReservedByMe, true);
    assert.equal(res.body.reservation.status, 'ACTIVE');
    assert.equal(res.body.reservation.statusHistory.length, 1);

    // Couple sees guest identity; Guest 2 does not
    const coupleView = await request(app)
      .get(`/api/weddings/${wedding.id}/reservations`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(coupleView.status, 200);
    assert.equal(coupleView.body.reservations.length, 1);
    assert.equal(coupleView.body.reservations[0].guest.name, 'Rohan Guest');

    const guest2View = await guest2Agent.get(`/api/weddings/${wedding.id}/reservations`);
    assert.equal(guest2View.status, 200);
    assert.equal(guest2View.body.reservations.length, 0);
  });

  it('prevents concurrent double-reservation conflicts', async () => {
    const [r1, r2] = await Promise.all([
      guest1Agent
        .post(`/api/gifts/${gift.id}/reserve`)
        .send({ confirmIdentityVisibility: true }),
      guest2Agent
        .post(`/api/gifts/${gift.id}/reserve`)
        .send({ confirmIdentityVisibility: true })
    ]);

    const statuses = [r1.status, r2.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409]);

    // Sequential duplicate reservation also rejected
    const dup = await guest2Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    assert.equal(dup.status, 409);
  });

  it('allows guest to cancel ACTIVE reservation and blocks cancelling another guest reservation', async () => {
    const res1 = await guest1Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    const reservationId = res1.body.reservation.id;

    // Guest 2 cannot cancel Guest 1's reservation
    const hijackedCancel = await guest2Agent.delete(`/api/reservations/${reservationId}`);
    assert.equal(hijackedCancel.status, 403);

    // Guest 1 cancels ACTIVE reservation -> gift returns to AVAILABLE
    const cancelRes = await guest1Agent.delete(`/api/reservations/${reservationId}`);
    assert.equal(cancelRes.status, 200);
    assert.equal(cancelRes.body.reservation.status, 'CANCELLED');
    assert.equal(cancelRes.body.gift.status, 'AVAILABLE');
    assert.equal(cancelRes.body.reservation.statusHistory.length, 2);

    // Guest 2 can now reserve the freed gift, preserving historical row
    const res2 = await guest2Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    assert.equal(res2.status, 201);
    assert.equal(mockSupabase.tables.gift_reservations.length, 2);
  });

  it('blocks guest from cancelling PURCHASED reservation; allows couple reset or mark received', async () => {
    const res1 = await guest1Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    const reservationId = res1.body.reservation.id;

    const purchaseRes = await guest1Agent.patch(
      `/api/reservations/${reservationId}/purchase`
    );
    assert.equal(purchaseRes.status, 200);
    assert.equal(purchaseRes.body.reservation.status, 'PURCHASED');
    assert.equal(purchaseRes.body.gift.status, 'PURCHASED');

    // Guest cannot cancel once PURCHASED
    const cancelAfterPurchase = await guest1Agent.delete(
      `/api/reservations/${reservationId}`
    );
    assert.equal(cancelAfterPurchase.status, 409);

    // Guest cannot call couple reset or receive endpoints
    const guestReset = await guest1Agent.post(`/api/reservations/${reservationId}/reset`);
    assert.equal(guestReset.status, 403);
    const guestReceive = await guest1Agent.patch(`/api/gifts/${gift.id}/receive`);
    assert.equal(guestReceive.status, 403);

    // Couple resets PURCHASED reservation back to AVAILABLE
    const resetRes = await request(app)
      .post(`/api/reservations/${reservationId}/reset`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({});
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.body.reservation.status, 'RESET_BY_COUPLE');
    assert.equal(resetRes.body.gift.status, 'AVAILABLE');

    // Guest 2 reserves & purchases, then couple marks RECEIVED
    const res2 = await guest2Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    await guest2Agent.patch(`/api/reservations/${res2.body.reservation.id}/purchase`);

    const receiveRes = await request(app)
      .patch(`/api/gifts/${gift.id}/receive`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(receiveRes.status, 200);
    assert.equal(receiveRes.body.gift.status, 'RECEIVED');
    assert.equal(receiveRes.body.gift.activeReservation.status, 'RECEIVED');
  });

  it('auto-expires stale reservations lazily and emits approaching-expiry warning', async () => {
    const res1 = await guest1Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });

    // 1) Approaching expiry (< 24h remaining)
    mockSupabase.tables.gift_reservations[0].expires_at = new Date(
      Date.now() + 6 * 60 * 60 * 1000
    ).toISOString();

    const myResList = await guest1Agent.get(`/api/weddings/${wedding.id}/reservations`);
    assert.equal(myResList.status, 200);
    assert.equal(myResList.body.reservations[0].expiringSoon, true);
    assert.ok(
      mockSupabase.tables.notifications.some((n) => n.type === 'RESERVATION_EXPIRING')
    );

    // 2) Past expiry -> automatically frees gift when checked
    mockSupabase.tables.gift_reservations[0].expires_at = new Date(
      Date.now() - 60_000
    ).toISOString();

    const giftsAfterExpiry = await guest2Agent.get(`/api/weddings/${wedding.id}/gifts`);
    assert.equal(giftsAfterExpiry.status, 200);
    assert.equal(giftsAfterExpiry.body.gifts[0].status, 'AVAILABLE');
    assert.equal(mockSupabase.tables.gift_reservations[0].status, 'EXPIRED');

    // Guest 2 can now reserve the expired gift
    const res2 = await guest2Agent
      .post(`/api/gifts/${gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    assert.equal(res2.status, 201);
    assert.notEqual(res2.body.reservation.id, res1.body.reservation.id);
  });
});
