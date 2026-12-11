import crypto from 'node:crypto';

/**
 * In-memory Supabase mock supporting Auth + relational table queries for automated tests.
 */
export const createMockSupabase = () => {
  const authUsers = new Map(); // email -> { id, email, password, user_metadata }
  const tokens = new Map(); // accessToken -> userId
  const refreshTokens = new Map(); // refreshToken -> userId

  const tables = {
    users: [],
    weddings: [],
    guest_sessions: [],
    wedding_members: [],
    invitations: [],
    gifts: [],
    gift_reservations: [],
    gift_suggestions: [],
    notifications: []
  };

  const issueTokens = (userId) => {
    const accessToken = `atk_${crypto.randomBytes(16).toString('hex')}`;
    const refreshToken = `rtk_${crypto.randomBytes(16).toString('hex')}`;
    tokens.set(accessToken, userId);
    refreshTokens.set(refreshToken, userId);
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_at: Math.floor(Date.now() / 1000) + 3600
    };
  };

  const authApi = {
    async signUp({ email, password, options = {} }) {
      const normalized = email.trim().toLowerCase();
      if (authUsers.has(normalized)) {
        return {
          data: { user: null, session: null },
          error: { message: 'User already registered', status: 422 }
        };
      }

      const id = crypto.randomUUID();
      const user = {
        id,
        email: normalized,
        password,
        user_metadata: options.data || {}
      };
      authUsers.set(normalized, user);
      const session = issueTokens(id);
      return { data: { user, session }, error: null };
    },

    async signInWithPassword({ email, password }) {
      const normalized = email.trim().toLowerCase();
      const user = authUsers.get(normalized);
      if (!user || user.password !== password) {
        return {
          data: { user: null, session: null },
          error: { message: 'Invalid login credentials', status: 400 }
        };
      }
      const session = issueTokens(user.id);
      return { data: { user, session }, error: null };
    },

    async refreshSession({ refresh_token: refreshToken }) {
      const userId = refreshTokens.get(refreshToken);
      if (!userId) {
        return {
          data: { session: null },
          error: { message: 'Invalid refresh token', status: 401 }
        };
      }
      refreshTokens.delete(refreshToken);
      const session = issueTokens(userId);
      return { data: { session }, error: null };
    },

    async getUser(accessToken) {
      const userId = tokens.get(accessToken);
      if (!userId) {
        return { data: { user: null }, error: { message: 'Invalid JWT', status: 401 } };
      }
      const user = [...authUsers.values()].find((u) => u.id === userId) || null;
      if (!user) {
        return { data: { user: null }, error: { message: 'User not found', status: 404 } };
      }
      return { data: { user }, error: null };
    },

    admin: {
      async signOut(accessToken) {
        tokens.delete(accessToken);
        return { error: null };
      }
    }
  };

  const applyFilters = (rows, filters) =>
    rows.filter((row) =>
      filters.every((f) => {
        if (f.type === 'eq') return row[f.col] === f.val;
        if (f.type === 'in') return f.vals.includes(row[f.col]);
        return true;
      })
    );

  const createQueryBuilder = (tableName) => {
    if (!tables[tableName]) {
      throw new Error(`Mock table not configured: ${tableName}`);
    }

    const state = {
      op: 'select',
      payload: null,
      filters: [],
      head: false,
      expectSingle: false,
      expectMaybeSingle: false
    };

    const execute = () => {
      const table = tables[tableName];
      const now = new Date().toISOString();

      if (state.op === 'insert') {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        const inserted = items.map((item) => {
          const row = {
            id: item.id || crypto.randomUUID(),
            created_at: item.created_at || now,
            updated_at: item.updated_at || now,
            joined_at: item.joined_at || now,
            last_seen_at: item.last_seen_at || now,
            is_read: item.is_read ?? false,
            metadata: item.metadata ?? {},
            ...item
          };
          table.push(row);
          return { ...row };
        });

        if (state.expectSingle) {
          return { data: inserted[0], error: null };
        }
        return { data: inserted, error: null };
      }

      if (state.op === 'upsert') {
        const items = Array.isArray(state.payload) ? state.payload : [state.payload];
        const upserted = items.map((item) => {
          const idx = table.findIndex((r) => r.id === item.id);
          if (idx >= 0) {
            table[idx] = { ...table[idx], ...item, updated_at: now };
            return { ...table[idx] };
          }
          const row = {
            id: item.id || crypto.randomUUID(),
            created_at: item.created_at || now,
            updated_at: now,
            ...item
          };
          table.push(row);
          return { ...row };
        });

        if (state.expectSingle) {
          return { data: upserted[0], error: null };
        }
        return { data: upserted, error: null };
      }

      if (state.op === 'update') {
        const matched = applyFilters(table, state.filters);
        const updated = matched.map((row) => {
          Object.assign(row, state.payload, { updated_at: now });
          return { ...row };
        });

        if (state.expectSingle) {
          return { data: updated[0] || null, error: null };
        }
        return { data: updated, error: null };
      }

      if (state.op === 'delete') {
        const matchedSet = new Set(applyFilters(table, state.filters));
        tables[tableName] = table.filter((r) => !matchedSet.has(r));
        return { data: [...matchedSet], error: null };
      }

      // select
      const matched = applyFilters(table, state.filters).map((r) => ({ ...r }));
      if (state.expectSingle) {
        if (matched.length !== 1) {
          return { data: null, error: { message: 'Row not found or not unique' } };
        }
        return { data: matched[0], error: null };
      }
      if (state.expectMaybeSingle) {
        return { data: matched[0] || null, error: null };
      }
      return {
        data: state.head ? null : matched,
        count: matched.length,
        error: null
      };
    };

    const builder = {
      select(_cols, opts = {}) {
        if (state.op === 'select') {
          state.head = Boolean(opts.head);
        }
        return builder;
      },
      insert(payload) {
        state.op = 'insert';
        state.payload = payload;
        return builder;
      },
      upsert(payload) {
        state.op = 'upsert';
        state.payload = payload;
        return builder;
      },
      update(payload) {
        state.op = 'update';
        state.payload = payload;
        return builder;
      },
      delete() {
        state.op = 'delete';
        return builder;
      },
      eq(col, val) {
        state.filters.push({ type: 'eq', col, val });
        return builder;
      },
      in(col, vals) {
        state.filters.push({ type: 'in', col, vals });
        return builder;
      },
      single() {
        state.expectSingle = true;
        return Promise.resolve(execute());
      },
      maybeSingle() {
        state.expectMaybeSingle = true;
        return Promise.resolve(execute());
      },
      then(resolve, reject) {
        return Promise.resolve(execute()).then(resolve, reject);
      },
      catch(reject) {
        return Promise.resolve(execute()).catch(reject);
      }
    };

    return builder;
  };

  const from = (tableName) => createQueryBuilder(tableName);

  const pushNotification = (weddingId, recipientMemberId, type, title, message, metadata = {}) => {
    tables.notifications.push({
      id: crypto.randomUUID(),
      wedding_id: weddingId,
      recipient_member_id: recipientMemberId,
      type,
      title,
      message,
      metadata,
      is_read: false,
      read_at: null,
      created_at: new Date().toISOString()
    });
  };

  const getActiveOwners = (weddingId) =>
    tables.wedding_members.filter(
      (m) => m.wedding_id === weddingId && m.role === 'OWNER' && m.status === 'ACTIVE'
    );

  const runExpireStale = (weddingId) => {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    let expiredCount = 0;

    for (const r of tables.gift_reservations) {
      if (r.wedding_id !== weddingId || r.status !== 'ACTIVE') continue;
      const gift = tables.gifts.find((g) => g.id === r.gift_id);
      const expMs = new Date(r.expires_at).getTime();

      if (expMs <= nowMs) {
        r.status = 'EXPIRED';
        r.expired_at = nowIso;
        r.updated_at = nowIso;
        r.status_history = [
          ...(r.status_history || []),
          { from_status: 'ACTIVE', to_status: 'EXPIRED', at: nowIso }
        ];
        if (gift && gift.status === 'RESERVED') {
          gift.status = 'AVAILABLE';
          gift.updated_at = nowIso;
        }
        pushNotification(
          weddingId,
          r.guest_member_id,
          'RESERVATION_EXPIRED',
          'Reservation expired',
          `Your reservation for "${gift?.name || 'gift'}" has expired.`,
          { giftId: r.gift_id, reservationId: r.id }
        );
        for (const owner of getActiveOwners(weddingId)) {
          pushNotification(
            weddingId,
            owner.id,
            'RESERVATION_EXPIRED',
            'Reservation expired',
            `Reservation for "${gift?.name || 'gift'}" expired.`,
            { giftId: r.gift_id, reservationId: r.id }
          );
        }
        expiredCount += 1;
      } else if (!r.expiry_warning_sent_at && expMs - nowMs <= 24 * 60 * 60 * 1000) {
        r.expiry_warning_sent_at = nowIso;
        pushNotification(
          weddingId,
          r.guest_member_id,
          'RESERVATION_EXPIRING',
          'Reservation expiring soon',
          `Your reservation for "${gift?.name || 'gift'}" expires within 24 hours.`,
          { giftId: r.gift_id, reservationId: r.id }
        );
      }
    }

    return expiredCount;
  };

  const rpc = async (fnName, params = {}) => {
    const now = new Date();
    const nowIso = now.toISOString();

    if (fnName === 'expire_stale_reservations') {
      return { data: runExpireStale(params.p_wedding_id), error: null };
    }

    if (fnName === 'reserve_gift_atomic') {
      const gift = tables.gifts.find((g) => g.id === params.p_gift_id);
      if (!gift) return { data: null, error: { message: 'GIFT_NOT_FOUND' } };

      runExpireStale(gift.wedding_id);

      const member = tables.wedding_members.find(
        (m) =>
          m.id === params.p_guest_member_id &&
          m.wedding_id === gift.wedding_id &&
          m.role === 'GUEST' &&
          m.status === 'ACTIVE'
      );
      if (!member) return { data: null, error: { message: 'GUEST_NOT_ACTIVE' } };
      if (gift.status !== 'AVAILABLE') {
        return { data: null, error: { message: 'GIFT_NOT_AVAILABLE' } };
      }

      const hasLive = tables.gift_reservations.some(
        (r) =>
          r.gift_id === gift.id && ['ACTIVE', 'PURCHASED', 'RECEIVED'].includes(r.status)
      );
      if (hasLive) {
        return { data: null, error: { message: 'GIFT_NOT_AVAILABLE', code: '23505' } };
      }

      const wedding = tables.weddings.find((w) => w.id === gift.wedding_id);
      const expiryDays = wedding?.reservation_expiry_days || 7;
      const expiresAt = new Date(now.getTime() + expiryDays * 86_400_000).toISOString();

      const reservation = {
        id: crypto.randomUUID(),
        gift_id: gift.id,
        wedding_id: gift.wedding_id,
        guest_member_id: member.id,
        status: 'ACTIVE',
        reserved_at: nowIso,
        expires_at: expiresAt,
        expiry_warning_sent_at: null,
        purchased_at: null,
        received_at: null,
        cancelled_at: null,
        expired_at: null,
        reset_at: null,
        reset_by: null,
        status_history: [{ from_status: null, to_status: 'ACTIVE', at: nowIso }],
        updated_at: nowIso
      };
      tables.gift_reservations.push(reservation);
      gift.status = 'RESERVED';
      gift.updated_at = nowIso;

      for (const owner of getActiveOwners(gift.wedding_id)) {
        pushNotification(
          gift.wedding_id,
          owner.id,
          'GIFT_RESERVED',
          'Gift reserved',
          `${member.guest_name} reserved "${gift.name}".`,
          { giftId: gift.id, reservationId: reservation.id }
        );
      }

      return { data: { ...reservation }, error: null };
    }

    if (fnName === 'mark_reservation_purchased_atomic') {
      const res = tables.gift_reservations.find((r) => r.id === params.p_reservation_id);
      if (!res) return { data: null, error: { message: 'RESERVATION_NOT_FOUND' } };
      if (res.guest_member_id !== params.p_guest_member_id) {
        return { data: null, error: { message: 'FORBIDDEN_RESERVATION' } };
      }
      if (res.status === 'ACTIVE' && new Date(res.expires_at).getTime() <= now.getTime()) {
        runExpireStale(res.wedding_id);
        return { data: null, error: { message: 'RESERVATION_EXPIRED' } };
      }
      if (res.status !== 'ACTIVE') {
        return { data: null, error: { message: 'INVALID_RESERVATION_STATE' } };
      }

      res.status = 'PURCHASED';
      res.purchased_at = nowIso;
      res.updated_at = nowIso;
      res.status_history = [
        ...(res.status_history || []),
        { from_status: 'ACTIVE', to_status: 'PURCHASED', at: nowIso }
      ];

      const gift = tables.gifts.find((g) => g.id === res.gift_id);
      if (gift) {
        gift.status = 'PURCHASED';
        gift.updated_at = nowIso;
      }
      const member = tables.wedding_members.find((m) => m.id === res.guest_member_id);
      for (const owner of getActiveOwners(res.wedding_id)) {
        pushNotification(
          res.wedding_id,
          owner.id,
          'GIFT_PURCHASED',
          'Gift marked purchased',
          `${member?.guest_name || 'Guest'} marked "${gift?.name}" purchased.`,
          { giftId: res.gift_id, reservationId: res.id }
        );
      }

      return { data: { ...res }, error: null };
    }

    if (fnName === 'cancel_reservation_atomic') {
      const res = tables.gift_reservations.find((r) => r.id === params.p_reservation_id);
      if (!res) return { data: null, error: { message: 'RESERVATION_NOT_FOUND' } };
      if (res.guest_member_id !== params.p_guest_member_id) {
        return { data: null, error: { message: 'FORBIDDEN_RESERVATION' } };
      }
      if (res.status === 'PURCHASED') {
        return { data: null, error: { message: 'PURCHASED_CANNOT_CANCEL' } };
      }
      if (res.status !== 'ACTIVE') {
        return { data: null, error: { message: 'INVALID_RESERVATION_STATE' } };
      }

      res.status = 'CANCELLED';
      res.cancelled_at = nowIso;
      res.updated_at = nowIso;
      res.status_history = [
        ...(res.status_history || []),
        { from_status: 'ACTIVE', to_status: 'CANCELLED', at: nowIso }
      ];

      const gift = tables.gifts.find((g) => g.id === res.gift_id);
      if (gift) {
        gift.status = 'AVAILABLE';
        gift.updated_at = nowIso;
      }

      pushNotification(
        res.wedding_id,
        res.guest_member_id,
        'RESERVATION_CANCELLED',
        'Reservation cancelled',
        `You cancelled your reservation for "${gift?.name}".`,
        { giftId: res.gift_id, reservationId: res.id }
      );
      for (const owner of getActiveOwners(res.wedding_id)) {
        pushNotification(
          res.wedding_id,
          owner.id,
          'RESERVATION_CANCELLED',
          'Reservation cancelled',
          `Reservation for "${gift?.name}" was cancelled.`,
          { giftId: res.gift_id, reservationId: res.id }
        );
      }

      return { data: { ...res }, error: null };
    }

    if (fnName === 'reset_reservation_by_couple_atomic') {
      const res = tables.gift_reservations.find((r) => r.id === params.p_reservation_id);
      if (!res) return { data: null, error: { message: 'RESERVATION_NOT_FOUND' } };
      const isOwner = tables.wedding_members.some(
        (m) =>
          m.wedding_id === res.wedding_id &&
          m.user_id === params.p_owner_user_id &&
          m.role === 'OWNER' &&
          m.status === 'ACTIVE'
      );
      if (!isOwner) return { data: null, error: { message: 'FORBIDDEN_OWNER' } };
      if (!['ACTIVE', 'PURCHASED'].includes(res.status)) {
        return { data: null, error: { message: 'INVALID_RESERVATION_STATE' } };
      }

      const prevStatus = res.status;
      res.status = 'RESET_BY_COUPLE';
      res.reset_at = nowIso;
      res.reset_by = params.p_owner_user_id;
      res.updated_at = nowIso;
      res.status_history = [
        ...(res.status_history || []),
        { from_status: prevStatus, to_status: 'RESET_BY_COUPLE', at: nowIso }
      ];

      const gift = tables.gifts.find((g) => g.id === res.gift_id);
      if (gift) {
        gift.status = 'AVAILABLE';
        gift.updated_at = nowIso;
      }

      pushNotification(
        res.wedding_id,
        res.guest_member_id,
        'RESERVATION_RESET',
        'Reservation reset by couple',
        `The couple made "${gift?.name}" available again.`,
        { giftId: res.gift_id, reservationId: res.id }
      );

      return { data: { ...res }, error: null };
    }

    if (fnName === 'mark_gift_received_atomic') {
      const gift = tables.gifts.find((g) => g.id === params.p_gift_id);
      if (!gift) return { data: null, error: { message: 'GIFT_NOT_FOUND' } };
      const isOwner = tables.wedding_members.some(
        (m) =>
          m.wedding_id === gift.wedding_id &&
          m.user_id === params.p_owner_user_id &&
          m.role === 'OWNER' &&
          m.status === 'ACTIVE'
      );
      if (!isOwner) return { data: null, error: { message: 'FORBIDDEN_OWNER' } };

      const live = tables.gift_reservations.find(
        (r) => r.gift_id === gift.id && ['ACTIVE', 'PURCHASED'].includes(r.status)
      );
      if (live) {
        const prev = live.status;
        live.status = 'RECEIVED';
        live.received_at = nowIso;
        live.updated_at = nowIso;
        live.status_history = [
          ...(live.status_history || []),
          { from_status: prev, to_status: 'RECEIVED', at: nowIso }
        ];
      }

      gift.status = 'RECEIVED';
      gift.updated_at = nowIso;
      return { data: { ...gift }, error: null };
    }

    if (fnName === 'approve_gift_suggestion_atomic') {
      const sug = tables.gift_suggestions.find((s) => s.id === params.p_suggestion_id);
      if (!sug) return { data: null, error: { message: 'SUGGESTION_NOT_FOUND' } };
      const isOwner = tables.wedding_members.some(
        (m) =>
          m.wedding_id === sug.wedding_id &&
          m.user_id === params.p_owner_user_id &&
          m.role === 'OWNER' &&
          m.status === 'ACTIVE'
      );
      if (!isOwner) return { data: null, error: { message: 'FORBIDDEN_OWNER' } };
      if (sug.approval_status !== 'PENDING') {
        return { data: null, error: { message: 'SUGGESTION_ALREADY_REVIEWED' } };
      }

      const newGift = {
        id: crypto.randomUUID(),
        wedding_id: sug.wedding_id,
        name: params.p_name || sug.gift_name,
        description: params.p_description ?? sug.description,
        category: params.p_category || sug.category || 'Other',
        image_url: sug.image_url,
        product_url: sug.product_url,
        estimated_price: params.p_estimated_price ?? sug.estimated_price,
        currency: sug.currency || 'INR',
        priority: params.p_priority || 'MEDIUM',
        quantity: params.p_quantity || 1,
        status: 'AVAILABLE',
        source_suggestion_id: sug.id,
        created_at: nowIso,
        updated_at: nowIso
      };
      tables.gifts.push(newGift);

      sug.approval_status = 'APPROVED';
      sug.reviewed_by = params.p_owner_user_id;
      sug.reviewed_at = nowIso;
      sug.created_gift_id = newGift.id;
      sug.updated_at = nowIso;

      pushNotification(
        sug.wedding_id,
        sug.guest_member_id,
        'SUGGESTION_APPROVED',
        'Gift suggestion approved',
        `Your suggestion "${newGift.name}" was approved and added to the registry!`,
        { suggestionId: sug.id, giftId: newGift.id }
      );
      for (const owner of getActiveOwners(sug.wedding_id)) {
        pushNotification(
          sug.wedding_id,
          owner.id,
          'SUGGESTION_APPROVED',
          'Gift suggestion approved',
          `Suggestion "${newGift.name}" was approved.`,
          { suggestionId: sug.id, giftId: newGift.id }
        );
      }

      return { data: { suggestion: { ...sug }, gift: { ...newGift } }, error: null };
    }

    if (fnName === 'reject_gift_suggestion_atomic') {
      const sug = tables.gift_suggestions.find((s) => s.id === params.p_suggestion_id);
      if (!sug) return { data: null, error: { message: 'SUGGESTION_NOT_FOUND' } };
      const isOwner = tables.wedding_members.some(
        (m) =>
          m.wedding_id === sug.wedding_id &&
          m.user_id === params.p_owner_user_id &&
          m.role === 'OWNER' &&
          m.status === 'ACTIVE'
      );
      if (!isOwner) return { data: null, error: { message: 'FORBIDDEN_OWNER' } };
      if (sug.approval_status !== 'PENDING') {
        return { data: null, error: { message: 'SUGGESTION_ALREADY_REVIEWED' } };
      }

      sug.approval_status = 'REJECTED';
      sug.reviewed_by = params.p_owner_user_id;
      sug.reviewed_at = nowIso;
      sug.rejection_reason = params.p_rejection_reason || null;
      sug.updated_at = nowIso;

      pushNotification(
        sug.wedding_id,
        sug.guest_member_id,
        'SUGGESTION_REJECTED',
        'Gift suggestion declined',
        `Your suggestion "${sug.gift_name}" was not added to the registry.`,
        { suggestionId: sug.id }
      );
      for (const owner of getActiveOwners(sug.wedding_id)) {
        pushNotification(
          sug.wedding_id,
          owner.id,
          'SUGGESTION_REJECTED',
          'Gift suggestion declined',
          `Suggestion "${sug.gift_name}" was declined.`,
          { suggestionId: sug.id }
        );
      }

      return { data: { ...sug }, error: null };
    }

    throw new Error(`Mock RPC not configured: ${fnName}`);
  };

  return {
    supabaseAuth: { auth: authApi, from, rpc },
    supabaseAdmin: { auth: authApi, from, rpc },
    tables
  };
};
