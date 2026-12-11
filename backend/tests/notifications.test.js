import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createMockSupabase } from './setup/mockSupabase.js';

describe('Phase 7 — Notifications, Dashboard Statistics & Activity Isolation', () => {
  let app;
  let mockSupabase;
  let coupleToken;
  let wedding;
  let gift1;
  let gift2;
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
        weddingLocation: 'Jaipur'
      });
    wedding = weddingRes.body.wedding;

    const g1 = await request(app)
      .post(`/api/weddings/${wedding.id}/gifts`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({ name: 'Toaster', category: 'Kitchen appliances', estimatedPrice: 2500 });
    gift1 = g1.body.gift;

    const g2 = await request(app)
      .post(`/api/weddings/${wedding.id}/gifts`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({ name: 'Lamp', category: 'Home decoration', estimatedPrice: 1800 });
    gift2 = g2.body.gift;

    guest1Agent = request.agent(app);
    await guest1Agent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({ name: 'Rohan Guest' });

    guest2Agent = request.agent(app);
    await guest2Agent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({ name: 'Priya Guest' });
  });

  it('computes live couple dashboard statistics and blocks guests', async () => {
    // Guest 1 reserves & purchases gift1
    const r1 = await guest1Agent
      .post(`/api/gifts/${gift1.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    await guest1Agent.patch(`/api/reservations/${r1.body.reservation.id}/purchase`);

    // Guest 2 suggests an item (remains PENDING)
    await guest2Agent
      .post(`/api/weddings/${wedding.id}/suggestions`)
      .send({ giftName: 'Coffee Maker', category: 'Kitchen appliances' });

    // Guest cannot access couple dashboard endpoint
    const guestDash = await guest1Agent.get(`/api/weddings/${wedding.id}/dashboard`);
    assert.equal(guestDash.status, 403);

    const dashRes = await request(app)
      .get(`/api/weddings/${wedding.id}/dashboard`)
      .set('Authorization', `Bearer ${coupleToken}`);

    assert.equal(dashRes.status, 200);
    assert.deepEqual(dashRes.body.stats, {
      totalGifts: 2,
      availableGifts: 1,
      reservedGifts: 0,
      purchasedGifts: 1,
      receivedGifts: 0,
      pendingSuggestions: 1,
      totalGuests: 2,
      unreadNotifications: dashRes.body.stats.unreadNotifications
    });
    assert.ok(dashRes.body.stats.unreadNotifications >= 5);
    assert.ok(dashRes.body.recentActivities.length >= 5);
  });

  it('lists, isolates, and marks notifications as read for both couples and guests', async () => {
    // Guest 1 reserves & cancels gift2 -> generates couple & guest notifications
    const r = await guest1Agent
      .post(`/api/gifts/${gift2.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    await guest1Agent.delete(`/api/reservations/${r.body.reservation.id}`);

    // Guest 1 gets suggestion approved -> generates SUGGESTION_APPROVED for Guest 1
    const sug = await guest1Agent
      .post(`/api/weddings/${wedding.id}/suggestions`)
      .send({ giftName: 'Silver Photo Frame', category: 'Home decoration' });
    await request(app)
      .post(`/api/suggestions/${sug.body.suggestion.id}/approve`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({});

    const coupleNotifs = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(coupleNotifs.status, 200);
    assert.ok(coupleNotifs.body.unreadCount > 0);
    assert.ok(
      coupleNotifs.body.notifications.some((n) => n.type === 'GUEST_JOINED')
    );

    const guest1Notifs = await guest1Agent.get('/api/notifications');
    assert.equal(guest1Notifs.status, 200);
    assert.equal(guest1Notifs.body.unreadCount, 2); // RESERVATION_CANCELLED + SUGGESTION_APPROVED

    // Guest 2 has zero notifications and CANNOT mark Guest 1's notification read
    const guest2Notifs = await guest2Agent.get('/api/notifications');
    assert.equal(guest2Notifs.status, 200);
    assert.equal(guest2Notifs.body.notifications.length, 0);

    const targetNotifId = guest1Notifs.body.notifications[0].id;
    const hijackRead = await guest2Agent.patch(
      `/api/notifications/${targetNotifId}/read`
    );
    assert.equal(hijackRead.status, 403);

    // Guest 1 marks one read, then marks remaining read-all
    const markOne = await guest1Agent.patch(`/api/notifications/${targetNotifId}/read`);
    assert.equal(markOne.status, 200);
    assert.equal(markOne.body.notification.isRead, true);

    const markAll = await guest1Agent
      .patch('/api/notifications/read-all')
      .send({ weddingId: wedding.id });
    assert.equal(markAll.status, 200);
    assert.equal(markAll.body.updatedCount, 1);

    const afterReadAll = await guest1Agent.get('/api/notifications?unreadOnly=true');
    assert.equal(afterReadAll.status, 200);
    assert.equal(afterReadAll.body.unreadCount, 0);
    assert.equal(afterReadAll.body.notifications.length, 0);
  });
});
