import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createMockSupabase } from './setup/mockSupabase.js';

describe('Phase 4 — Gift Registry CRUD, Filtering & Read-Only Guest Privacy', () => {
  let app;
  let mockSupabase;
  let coupleToken;
  let wedding;
  let guestAgent;
  let guestMemberId;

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

    guestAgent = request.agent(app);
    const joinRes = await guestAgent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({ name: 'Rohan Guest', phone: '9876543210', email: 'rohan@example.com' });
    guestMemberId = joinRes.body.member.id;
  });

  const addGift = async (overrides = {}) => {
    const res = await request(app)
      .post(`/api/weddings/${wedding.id}/gifts`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({
        name: 'Philips Air Fryer',
        description: 'XL Digital Black',
        category: 'Kitchen appliances',
        estimatedPrice: 8999,
        priority: 'HIGH',
        quantity: 1,
        productUrl: 'https://www.amazon.in/dp/B000123',
        ...overrides
      });
    return res;
  };

  it('creates, updates, and deletes gifts with strict validation', async () => {
    const badCat = await addGift({ category: 'InvalidCategory' });
    assert.equal(badCat.status, 400);

    const badUrl = await addGift({ productUrl: 'javascript:alert(1)' });
    assert.equal(badUrl.status, 400);

    const badPrice = await addGift({ estimatedPrice: -50 });
    assert.equal(badPrice.status, 400);

    const createdRes = await addGift();
    assert.equal(createdRes.status, 201);
    const gift = createdRes.body.gift;
    assert.equal(gift.name, 'Philips Air Fryer');
    assert.equal(gift.estimatedPrice, '8999.00');
    assert.equal(gift.currency, 'INR');
    assert.equal(gift.status, 'AVAILABLE');

    // Cannot tamper with gift status via PUT
    const tamperRes = await request(app)
      .put(`/api/gifts/${gift.id}`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({ status: 'RECEIVED' });
    assert.equal(tamperRes.status, 400);

    // Valid update
    const updateRes = await request(app)
      .put(`/api/gifts/${gift.id}`)
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({ estimatedPrice: 9499.5, priority: 'MEDIUM', quantity: 2 });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.body.gift.estimatedPrice, '9499.50');
    assert.equal(updateRes.body.gift.priority, 'MEDIUM');
    assert.equal(updateRes.body.gift.quantity, 2);

    // Delete available gift succeeds
    const delRes = await request(app)
      .delete(`/api/gifts/${gift.id}`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(delRes.status, 200);

    const afterDel = await request(app)
      .get(`/api/gifts/${gift.id}`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(afterDel.status, 404);
  });

  it('prevents deleting a reserved or purchased gift with 409 CONFLICT', async () => {
    const created = await addGift({ name: 'Espresso Machine', category: 'Electronics' });
    const giftId = created.body.gift.id;

    // Simulate active reservation
    mockSupabase.tables.gifts[0].status = 'RESERVED';
    mockSupabase.tables.gift_reservations.push({
      id: crypto.randomUUID(),
      gift_id: giftId,
      wedding_id: wedding.id,
      guest_member_id: guestMemberId,
      status: 'ACTIVE',
      reserved_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 86_400_000).toISOString()
    });

    const delBlocked = await request(app)
      .delete(`/api/gifts/${giftId}`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(delBlocked.status, 409);
  });

  it('enforces read-only guest permissions and blocks unjoined guests', async () => {
    const created = await addGift({ name: 'Dinnerware Set', category: 'Kitchenware' });
    const giftId = created.body.gift.id;

    // Joined guest can browse list and detail
    const guestList = await guestAgent.get(`/api/weddings/${wedding.id}/gifts`);
    assert.equal(guestList.status, 200);
    assert.equal(guestList.body.gifts.length, 1);

    const guestDetail = await guestAgent.get(`/api/gifts/${giftId}`);
    assert.equal(guestDetail.status, 200);

    // Joined guest CANNOT create, edit, or delete gifts
    const guestCreate = await guestAgent
      .post(`/api/weddings/${wedding.id}/gifts`)
      .send({ name: 'Hacked Gift', category: 'Other' });
    assert.equal(guestCreate.status, 403);

    const guestEdit = await guestAgent
      .put(`/api/gifts/${giftId}`)
      .send({ name: 'Hacked Name' });
    assert.equal(guestEdit.status, 403);

    const guestDelete = await guestAgent.delete(`/api/gifts/${giftId}`);
    assert.equal(guestDelete.status, 403);

    // Unjoined outsider guest cannot read wedding gifts
    const otherAgent = request.agent(app);
    const otherWeddingRes = await request(app)
      .post('/api/weddings')
      .set('Authorization', `Bearer ${coupleToken}`)
      .send({
        weddingName: 'Second Wedding',
        partner1Name: 'X',
        partner2Name: 'Y',
        weddingDate: '2027-01-10',
        weddingLocation: 'Pune'
      });
    await otherAgent
      .post(`/api/invitations/${otherWeddingRes.body.wedding.invitationCode}/join`)
      .send({ name: 'Outsider Guest' });

    const forbiddenGifts = await otherAgent.get(`/api/weddings/${wedding.id}/gifts`);
    assert.equal(forbiddenGifts.status, 403);
  });

  it('supports search, category/status filters, and price/priority sorting', async () => {
    await addGift({
      name: 'Sony Soundbar',
      category: 'Electronics',
      estimatedPrice: 18000,
      priority: 'LOW'
    });
    await addGift({
      name: 'Borosil Tea Set',
      category: 'Kitchenware',
      estimatedPrice: 2500,
      priority: 'HIGH'
    });
    await addGift({
      name: 'Dyson Vacuum',
      category: 'Home decoration',
      estimatedPrice: 32000,
      priority: 'MEDIUM'
    });

    const searchRes = await guestAgent.get(
      `/api/weddings/${wedding.id}/gifts?search=tea`
    );
    assert.equal(searchRes.status, 200);
    assert.equal(searchRes.body.gifts.length, 1);
    assert.equal(searchRes.body.gifts[0].name, 'Borosil Tea Set');

    const catRes = await guestAgent.get(
      `/api/weddings/${wedding.id}/gifts?category=Electronics`
    );
    assert.equal(catRes.body.gifts.length, 1);
    assert.equal(catRes.body.gifts[0].name, 'Sony Soundbar');

    const priceAsc = await guestAgent.get(
      `/api/weddings/${wedding.id}/gifts?sort=price_asc`
    );
    assert.deepEqual(
      priceAsc.body.gifts.map((g) => g.name),
      ['Borosil Tea Set', 'Sony Soundbar', 'Dyson Vacuum']
    );

    const prioritySort = await guestAgent.get(
      `/api/weddings/${wedding.id}/gifts?sort=priority`
    );
    assert.deepEqual(
      prioritySort.body.gifts.map((g) => g.priority),
      ['HIGH', 'MEDIUM', 'LOW']
    );
  });

  it('exposes reserving guest identity to couple while hiding it from other guests', async () => {
    const created = await addGift({ name: 'Luxury Luggage', category: 'Travel' });
    const giftId = created.body.gift.id;

    // Seed reservation by Rohan
    mockSupabase.tables.gifts[0].status = 'RESERVED';
    mockSupabase.tables.gift_reservations.push({
      id: crypto.randomUUID(),
      gift_id: giftId,
      wedding_id: wedding.id,
      guest_member_id: guestMemberId,
      status: 'ACTIVE',
      reserved_at: new Date().toISOString(),
      expires_at: new Date(Date.now() + 86_400_000).toISOString()
    });

    // Couple sees full reserving guest identity
    const coupleRes = await request(app)
      .get(`/api/weddings/${wedding.id}/gifts`)
      .set('Authorization', `Bearer ${coupleToken}`);
    assert.equal(coupleRes.status, 200);
    assert.equal(coupleRes.body.gifts[0].activeReservation.guest.name, 'Rohan Guest');
    assert.equal(coupleRes.body.gifts[0].activeReservation.guest.phone, '+919876543210');

    // Second guest joins same wedding
    const secondGuestAgent = request.agent(app);
    await secondGuestAgent
      .post(`/api/invitations/${wedding.invitationCode}/join`)
      .send({ name: 'Second Guest' });

    const secondGuestView = await secondGuestAgent.get(`/api/gifts/${giftId}`);
    assert.equal(secondGuestView.status, 200);
    assert.equal(secondGuestView.body.gift.status, 'RESERVED');
    assert.equal(secondGuestView.body.gift.isReservedByMe, false);
    assert.equal(secondGuestView.body.gift.activeReservation, undefined);
    assert.equal(secondGuestView.body.gift.myReservation, null);
  });
});
