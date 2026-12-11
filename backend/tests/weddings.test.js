import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createMockSupabase } from './setup/mockSupabase.js';

describe('Phase 3 — Wedding Management, Partner Co-Owners & Guest Controls', () => {
  let app;
  let mockSupabase;
  let partner1Token;
  let partner2Token;
  let outsiderToken;

  const registerUser = async (fullName, email) => {
    const res = await request(app).post('/api/auth/register').send({
      fullName,
      email,
      password: 'Password123'
    });
    assert.equal(res.status, 201);
    return res.body.session.accessToken;
  };

  beforeEach(async () => {
    mockSupabase = createMockSupabase();
    app = createApp({ supabase: mockSupabase, disableRateLimit: true });

    partner1Token = await registerUser('Aarav Sharma', 'aarav@example.com');
    partner2Token = await registerUser('Meera Kapoor', 'meera@example.com');
    outsiderToken = await registerUser('Other Couple', 'other@example.com');
  });

  const createSampleWedding = async (token = partner1Token) => {
    const res = await request(app)
      .post('/api/weddings')
      .set('Authorization', `Bearer ${token}`)
      .send({
        weddingName: 'Aarav & Meera Wedding',
        partner1Name: 'Aarav Sharma',
        partner2Name: 'Meera Kapoor',
        weddingDate: '2026-12-20',
        weddingLocation: 'Jaipur, Rajasthan',
        description: 'Celebrating together!',
        reservationExpiryDays: 10
      });
    assert.equal(res.status, 201);
    return res.body.wedding;
  };

  it('creates, lists, updates, and deletes weddings scoped strictly to owners', async () => {
    const badUrl = await request(app)
      .post('/api/weddings')
      .set('Authorization', `Bearer ${partner1Token}`)
      .send({
        weddingName: 'Test Wedding',
        partner1Name: 'A',
        partner2Name: 'B',
        weddingDate: '2026-12-20',
        weddingLocation: 'Delhi',
        coverImageUrl: 'javascript:alert(1)'
      });
    assert.equal(badUrl.status, 400);

    const wedding = await createSampleWedding();
    assert.equal(wedding.currency, 'INR');
    assert.equal(wedding.timezone, 'Asia/Kolkata');
    assert.equal(wedding.reservationExpiryDays, 10);
    assert.ok(wedding.invitationUrl.includes(`/wedding/${wedding.invitationCode}`));

    // Partner 1 lists wedding
    const list1 = await request(app)
      .get('/api/weddings')
      .set('Authorization', `Bearer ${partner1Token}`);
    assert.equal(list1.status, 200);
    assert.equal(list1.body.weddings.length, 1);

    // Outsider cannot see or modify Partner 1's wedding
    const listOutsider = await request(app)
      .get('/api/weddings')
      .set('Authorization', `Bearer ${outsiderToken}`);
    assert.equal(listOutsider.body.weddings.length, 0);

    const forbiddenUpdate = await request(app)
      .put(`/api/weddings/${wedding.id}`)
      .set('Authorization', `Bearer ${outsiderToken}`)
      .send({ weddingLocation: 'Mumbai' });
    assert.equal(forbiddenUpdate.status, 403);

    // Partner 1 updates wedding
    const updated = await request(app)
      .put(`/api/weddings/${wedding.id}`)
      .set('Authorization', `Bearer ${partner1Token}`)
      .send({ weddingLocation: 'Udaipur, Rajasthan', reservationExpiryDays: 5 });
    assert.equal(updated.status, 200);
    assert.equal(updated.body.wedding.weddingLocation, 'Udaipur, Rajasthan');
    assert.equal(updated.body.wedding.reservationExpiryDays, 5);

    // Partner 1 deletes wedding
    const del = await request(app)
      .delete(`/api/weddings/${wedding.id}`)
      .set('Authorization', `Bearer ${partner1Token}`);
    assert.equal(del.status, 200);

    const afterDel = await request(app)
      .get('/api/weddings')
      .set('Authorization', `Bearer ${partner1Token}`);
    assert.equal(afterDel.body.weddings.length, 0);
  });

  it('toggles and regenerates guest invitation links', async () => {
    const wedding = await createSampleWedding();
    const oldCode = wedding.invitationCode;

    // Disable invites
    const disableRes = await request(app)
      .post(`/api/weddings/${wedding.id}/invitations`)
      .set('Authorization', `Bearer ${partner1Token}`)
      .send({ action: 'toggle', invitationsEnabled: false });
    assert.equal(disableRes.status, 200);
    assert.equal(disableRes.body.invitationsEnabled, false);

    const joinBlocked = await request(app)
      .post(`/api/invitations/${oldCode}/join`)
      .send({ name: 'Blocked Guest' });
    assert.equal(joinBlocked.status, 403);

    // Re-enable and regenerate code
    await request(app)
      .post(`/api/weddings/${wedding.id}/invitations`)
      .set('Authorization', `Bearer ${partner1Token}`)
      .send({ action: 'toggle', invitationsEnabled: true });

    const regenRes = await request(app)
      .post(`/api/weddings/${wedding.id}/invitations`)
      .set('Authorization', `Bearer ${partner1Token}`)
      .send({ action: 'regenerate' });
    assert.equal(regenRes.status, 200);
    assert.notEqual(regenRes.body.invitationCode, oldCode);

    // Old link no longer works; new link works
    const oldPreview = await request(app).get(`/api/invitations/${oldCode}`);
    assert.equal(oldPreview.status, 404);

    const newJoin = await request(app)
      .post(`/api/invitations/${regenRes.body.invitationCode}/join`)
      .send({ name: 'New Guest' });
    assert.equal(newJoin.status, 201);
  });

  it('invites a second partner as co-owner and prevents a 3rd owner', async () => {
    const wedding = await createSampleWedding();

    // Email-restricted partner invite
    const inviteRes = await request(app)
      .post(`/api/weddings/${wedding.id}/partner-invitations`)
      .set('Authorization', `Bearer ${partner1Token}`)
      .send({ invitedEmail: 'meera@example.com' });
    assert.equal(inviteRes.status, 201);
    const partnerCode = inviteRes.body.inviteCode;

    // Wrong couple user cannot accept
    const wrongAccept = await request(app)
      .post(`/api/invitations/partner/${partnerCode}/accept`)
      .set('Authorization', `Bearer ${outsiderToken}`);
    assert.equal(wrongAccept.status, 403);

    // Partner 2 accepts and gains full owner permissions
    const acceptRes = await request(app)
      .post(`/api/invitations/partner/${partnerCode}/accept`)
      .set('Authorization', `Bearer ${partner2Token}`);
    assert.equal(acceptRes.status, 200);
    assert.equal(acceptRes.body.role, 'OWNER');

    const overviewRes = await request(app)
      .get(`/api/weddings/${wedding.id}`)
      .set('Authorization', `Bearer ${partner2Token}`);
    assert.equal(overviewRes.status, 200);
    assert.equal(overviewRes.body.owners.length, 2);

    // Cannot create a 3rd owner invite
    const thirdInvite = await request(app)
      .post(`/api/weddings/${wedding.id}/partner-invitations`)
      .set('Authorization', `Bearer ${partner1Token}`)
      .send({});
    assert.equal(thirdInvite.status, 409);
  });

  it('allows couple to list and remove guests, freeing active reservations, and blocks guests from couple routes', async () => {
    const wedding = await createSampleWedding();
    const guestAgent = request.agent(app);

    const joinRes = await guestAgent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({ name: 'Rohan Guest', phone: '9876543210' });
    assert.equal(joinRes.status, 201);
    const guestMemberId = joinRes.body.member.id;

    // Seed an active gift reservation for Rohan to verify cleanup upon removal
    const giftId = crypto.randomUUID();
    mockSupabase.tables.gifts.push({
      id: giftId,
      wedding_id: wedding.id,
      name: 'Mixer Grinder',
      category: 'Kitchen appliances',
      status: 'RESERVED'
    });
    mockSupabase.tables.gift_reservations.push({
      id: crypto.randomUUID(),
      gift_id: giftId,
      wedding_id: wedding.id,
      guest_member_id: guestMemberId,
      status: 'ACTIVE'
    });

    // Guest is blocked from couple management endpoints
    const guestListAttempt = await guestAgent.get(`/api/weddings/${wedding.id}/guests`);
    assert.equal(guestListAttempt.status, 403);

    const guestUpdateAttempt = await guestAgent
      .put(`/api/weddings/${wedding.id}`)
      .send({ weddingLocation: 'Hacked' });
    assert.equal(guestUpdateAttempt.status, 403);

    // Couple views joined guests
    const guestsRes = await request(app)
      .get(`/api/weddings/${wedding.id}/guests`)
      .set('Authorization', `Bearer ${partner1Token}`);
    assert.equal(guestsRes.status, 200);
    assert.equal(guestsRes.body.guests.length, 1);
    assert.equal(guestsRes.body.guests[0].guestName, 'Rohan Guest');
    assert.equal(guestsRes.body.guests[0].activeReservationsCount, 1);

    // Couple removes guest -> cancels active reservation & restores gift to AVAILABLE
    const removeRes = await request(app)
      .delete(`/api/weddings/${wedding.id}/guests/${guestMemberId}`)
      .set('Authorization', `Bearer ${partner1Token}`);
    assert.equal(removeRes.status, 200);

    assert.equal(mockSupabase.tables.gifts[0].status, 'AVAILABLE');
    assert.equal(mockSupabase.tables.gift_reservations[0].status, 'CANCELLED');

    const deniedAfterRemoval = await guestAgent.get(`/api/weddings/${wedding.id}`);
    assert.equal(deniedAfterRemoval.status, 403);
  });
});
