import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createMockSupabase } from './setup/mockSupabase.js';

describe('Phase 6 — Gift Suggestions, Approval & Duplicate Prevention', () => {
  let app;
  let mockSupabase;
  let coupleToken;
  let wedding;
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

    await request(app)
      .post(`/api/weddings/${wedding.id}/gifts`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({
        name: 'Philips Air Fryer',
        category: 'Kitchen appliances',
        estimatedPrice: 8999
      });

    guest1Agent = request.agent(app);
    await guest1Agent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({ name: 'Rohan Guest', phone: '9876543210' });

    guest2Agent = request.agent(app);
    await guest2Agent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({ name: 'Priya Guest' });
  });

  it('creates a gift suggestion, notifies couple, and isolates guest visibility', async () => {
    const res = await guest1Agent
      .post(`/api/weddings/${wedding.id}/suggestions`)
      .send({
        giftName: 'Copper Dinner Set',
        category: 'Kitchenware',
        estimatedPrice: 4500,
        description: 'Traditional hammered finish'
      });

    assert.equal(res.status, 201);
    assert.equal(res.body.suggestion.giftName, 'Copper Dinner Set');
    assert.equal(res.body.suggestion.approvalStatus, 'PENDING');
    assert.equal(res.body.suggestion.estimatedPrice, '4500.00');

    // Couple receives SUGGESTION_RECEIVED notification & sees suggesting guest details
    assert.ok(
      mockSupabase.tables.notifications.some((n) => n.type === 'SUGGESTION_RECEIVED')
    );

    const coupleList = await request(app)
      .get(`/api/weddings/${wedding.id}/suggestions`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(coupleList.status, 200);
    assert.equal(coupleList.body.suggestions.length, 1);
    assert.equal(coupleList.body.suggestions[0].guest.name, 'Rohan Guest');

    // Guest 2 cannot see Guest 1's suggestion
    const guest2List = await guest2Agent.get(`/api/weddings/${wedding.id}/suggestions`);
    assert.equal(guest2List.status, 200);
    assert.equal(guest2List.body.suggestions.length, 0);
  });

  it('prevents duplicate suggestions against existing gifts and pending suggestions', async () => {
    const dupExistingGift = await guest1Agent
      .post(`/api/weddings/${wedding.id}/suggestions`)
      .send({ giftName: '  philips   air fryer ' });
    assert.equal(dupExistingGift.status, 409);

    const firstSug = await guest1Agent
      .post(`/api/weddings/${wedding.id}/suggestions`)
      .send({ giftName: 'Instax Mini Camera', category: 'Electronics' });
    assert.equal(firstSug.status, 201);

    const dupPending = await guest2Agent
      .post(`/api/weddings/${wedding.id}/suggestions`)
      .send({ giftName: 'instax mini   camera', category: 'Electronics' });
    assert.equal(dupPending.status, 409);
  });

  it('blocks guests from approving or rejecting suggestions and approves atomically into registry', async () => {
    const created = await guest1Agent
      .post(`/api/weddings/${wedding.id}/suggestions`)
      .send({
        giftName: 'Marble Coaster Set',
        category: 'Home decoration',
        estimatedPrice: 1500
      });
    const sugId = created.body.suggestion.id;

    // Guest cannot approve or reject own suggestion
    const selfApprove = await guest1Agent.post(`/api/suggestions/${sugId}/approve`);
    assert.equal(selfApprove.status, 403);
    const selfReject = await guest1Agent.post(`/api/suggestions/${sugId}/reject`);
    assert.equal(selfReject.status, 403);

    // Couple approves suggestion -> creates AVAILABLE gift + notifies guest
    const approveRes = await request(app)
      .post(`/api/suggestions/${sugId}/approve`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({ priority: 'HIGH' });

    assert.equal(approveRes.status, 200);
    assert.equal(approveRes.body.suggestion.approvalStatus, 'APPROVED');
    assert.equal(approveRes.body.gift.name, 'Marble Coaster Set');
    assert.equal(approveRes.body.gift.status, 'AVAILABLE');
    assert.equal(approveRes.body.gift.priority, 'HIGH');
    assert.equal(approveRes.body.gift.sourceSuggestionId, sugId);

    assert.ok(
      mockSupabase.tables.notifications.some((n) => n.type === 'SUGGESTION_APPROVED')
    );

    // Newly approved gift is immediately reservable by guests
    const reserveApproved = await guest2Agent
      .post(`/api/gifts/${approveRes.body.gift.id}/reserve`)
      .send({ confirmIdentityVisibility: true });
    assert.equal(reserveApproved.status, 201);

    // Cannot approve/reject an already reviewed suggestion
    const secondApprove = await request(app)
      .post(`/api/suggestions/${sugId}/approve`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({});
    assert.equal(secondApprove.status, 409);
  });

  it('rejects a suggestion with optional reason and notifies guest', async () => {
    const created = await guest1Agent
      .post(`/api/weddings/${wedding.id}/suggestions`)
      .send({ giftName: 'Giant Bean Bag', category: 'Home furniture' });
    const sugId = created.body.suggestion.id;

    const rejectRes = await request(app)
      .post(`/api/suggestions/${sugId}/reject`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({ rejectionReason: 'Not enough space in our apartment' });

    assert.equal(rejectRes.status, 200);
    assert.equal(rejectRes.body.suggestion.approvalStatus, 'REJECTED');
    assert.equal(
      rejectRes.body.suggestion.rejectionReason,
      'Not enough space in our apartment'
    );

    assert.ok(
      mockSupabase.tables.notifications.some((n) => n.type === 'SUGGESTION_REJECTED')
    );

    // Guest sees updated status & reason
    const guestList = await guest1Agent.get(`/api/weddings/${wedding.id}/suggestions`);
    assert.equal(guestList.body.suggestions[0].approvalStatus, 'REJECTED');
    assert.equal(
      guestList.body.suggestions[0].rejectionReason,
      'Not enough space in our apartment'
    );
  });
});
