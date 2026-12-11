-- ============================================================================
-- WedWish — Phase 5: Atomic Reservation & Expiry PL/pgSQL Functions
-- Target: PostgreSQL 15+ (Supabase)
-- ============================================================================

-- Helper for checking owner inside SECURITY DEFINER functions
CREATE OR REPLACE FUNCTION public.is_wedding_owner_user(
  p_wedding_id UUID,
  p_user_id UUID
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM public.wedding_members wm
     WHERE wm.wedding_id = p_wedding_id
       AND wm.user_id = p_user_id
       AND wm.role = 'OWNER'
       AND wm.status = 'ACTIVE'
  );
$$;

-- ----------------------------------------------------------------------------
-- 1. Expire stale ACTIVE reservations & generate approaching-expiry warnings
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.expire_stale_reservations(p_wedding_id UUID)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_expired_count INTEGER := 0;
  v_rec RECORD;
  v_owner RECORD;
  v_gift_name TEXT;
BEGIN
  -- Expire any ACTIVE reservations past expires_at
  FOR v_rec IN
    SELECT r.id, r.gift_id, r.guest_member_id, g.name AS gift_name
      FROM public.gift_reservations r
      JOIN public.gifts g ON g.id = r.gift_id
     WHERE r.wedding_id = p_wedding_id
       AND r.status = 'ACTIVE'
       AND r.expires_at <= NOW()
     FOR UPDATE OF r SKIP LOCKED
  LOOP
    UPDATE public.gift_reservations
       SET status = 'EXPIRED',
           expired_at = NOW()
     WHERE id = v_rec.id;

    UPDATE public.gifts
       SET status = 'AVAILABLE'
     WHERE id = v_rec.gift_id
       AND status = 'RESERVED';

    INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
    VALUES (
      p_wedding_id,
      v_rec.guest_member_id,
      'RESERVATION_EXPIRED',
      'Reservation expired',
      format('Your reservation for "%s" has expired and is now available to other guests.', v_rec.gift_name),
      jsonb_build_object('giftId', v_rec.gift_id, 'reservationId', v_rec.id)
    );

    FOR v_owner IN
      SELECT id
        FROM public.wedding_members
       WHERE wedding_id = p_wedding_id
         AND role = 'OWNER'
         AND status = 'ACTIVE'
    LOOP
      INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
      VALUES (
        p_wedding_id,
        v_owner.id,
        'RESERVATION_EXPIRED',
        'Reservation expired',
        format('A reservation for "%s" expired and returned to Available.', v_rec.gift_name),
        jsonb_build_object('giftId', v_rec.gift_id, 'reservationId', v_rec.id)
      );
    END LOOP;

    v_expired_count := v_expired_count + 1;
  END LOOP;

  -- Generate one-time approaching-expiry warning (< 24h remaining)
  FOR v_rec IN
    SELECT r.id, r.gift_id, r.guest_member_id, r.expires_at, g.name AS gift_name
      FROM public.gift_reservations r
      JOIN public.gifts g ON g.id = r.gift_id
     WHERE r.wedding_id = p_wedding_id
       AND r.status = 'ACTIVE'
       AND r.expiry_warning_sent_at IS NULL
       AND r.expires_at > NOW()
       AND r.expires_at <= NOW() + INTERVAL '24 hours'
     FOR UPDATE OF r SKIP LOCKED
  LOOP
    UPDATE public.gift_reservations
       SET expiry_warning_sent_at = NOW()
     WHERE id = v_rec.id;

    INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
    VALUES (
      p_wedding_id,
      v_rec.guest_member_id,
      'RESERVATION_EXPIRING',
      'Reservation expiring soon',
      format('Your reservation for "%s" expires within 24 hours. Mark it as purchased if you bought it!', v_rec.gift_name),
      jsonb_build_object('giftId', v_rec.gift_id, 'reservationId', v_rec.id, 'expiresAt', v_rec.expires_at)
    );
  END LOOP;

  RETURN v_expired_count;
END;
$$;

-- ----------------------------------------------------------------------------
-- 2. Atomically reserve an AVAILABLE gift
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_gift_atomic(
  p_gift_id UUID,
  p_guest_member_id UUID
)
RETURNS public.gift_reservations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gift public.gifts%ROWTYPE;
  v_member public.wedding_members%ROWTYPE;
  v_expiry_days INTEGER;
  v_reservation public.gift_reservations%ROWTYPE;
  v_owner RECORD;
BEGIN
  SELECT * INTO v_gift
    FROM public.gifts
   WHERE id = p_gift_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GIFT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  -- Clear any expired hold on this wedding before checking status
  PERFORM public.expire_stale_reservations(v_gift.wedding_id);

  SELECT * INTO v_gift
    FROM public.gifts
   WHERE id = p_gift_id
   FOR UPDATE;

  SELECT * INTO v_member
    FROM public.wedding_members
   WHERE id = p_guest_member_id
     AND wedding_id = v_gift.wedding_id
     AND role = 'GUEST'
     AND status = 'ACTIVE';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GUEST_NOT_ACTIVE' USING ERRCODE = 'P0001';
  END IF;

  IF v_gift.status <> 'AVAILABLE' THEN
    RAISE EXCEPTION 'GIFT_NOT_AVAILABLE' USING ERRCODE = 'P0001';
  END IF;

  SELECT reservation_expiry_days
    INTO v_expiry_days
    FROM public.weddings
   WHERE id = v_gift.wedding_id;

  INSERT INTO public.gift_reservations (
    gift_id,
    wedding_id,
    guest_member_id,
    status,
    reserved_at,
    expires_at
  )
  VALUES (
    v_gift.id,
    v_gift.wedding_id,
    v_member.id,
    'ACTIVE',
    NOW(),
    NOW() + make_interval(days => COALESCE(v_expiry_days, 7))
  )
  RETURNING * INTO v_reservation;

  UPDATE public.gifts
     SET status = 'RESERVED'
   WHERE id = v_gift.id;

  FOR v_owner IN
    SELECT id
      FROM public.wedding_members
     WHERE wedding_id = v_gift.wedding_id
       AND role = 'OWNER'
       AND status = 'ACTIVE'
  LOOP
    INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
    VALUES (
      v_gift.wedding_id,
      v_owner.id,
      'GIFT_RESERVED',
      'Gift reserved',
      format('%s reserved "%s".', v_member.guest_name, v_gift.name),
      jsonb_build_object(
        'giftId', v_gift.id,
        'reservationId', v_reservation.id,
        'guestMemberId', v_member.id
      )
    );
  END LOOP;

  RETURN v_reservation;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. Guest marks their ACTIVE reservation as PURCHASED
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_reservation_purchased_atomic(
  p_reservation_id UUID,
  p_guest_member_id UUID
)
RETURNS public.gift_reservations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res public.gift_reservations%ROWTYPE;
  v_gift public.gifts%ROWTYPE;
  v_guest_name TEXT;
  v_owner RECORD;
BEGIN
  SELECT * INTO v_res
    FROM public.gift_reservations
   WHERE id = p_reservation_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESERVATION_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_res.guest_member_id <> p_guest_member_id THEN
    RAISE EXCEPTION 'FORBIDDEN_RESERVATION' USING ERRCODE = 'P0001';
  END IF;

  IF v_res.status = 'ACTIVE' AND v_res.expires_at <= NOW() THEN
    PERFORM public.expire_stale_reservations(v_res.wedding_id);
    RAISE EXCEPTION 'RESERVATION_EXPIRED' USING ERRCODE = 'P0001';
  END IF;

  IF v_res.status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'INVALID_RESERVATION_STATE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.gift_reservations
     SET status = 'PURCHASED',
         purchased_at = NOW()
   WHERE id = v_res.id
   RETURNING * INTO v_res;

  UPDATE public.gifts
     SET status = 'PURCHASED'
   WHERE id = v_res.gift_id
   RETURNING * INTO v_gift;

  SELECT guest_name INTO v_guest_name
    FROM public.wedding_members
   WHERE id = p_guest_member_id;

  FOR v_owner IN
    SELECT id
      FROM public.wedding_members
     WHERE wedding_id = v_res.wedding_id
       AND role = 'OWNER'
       AND status = 'ACTIVE'
  LOOP
    INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
    VALUES (
      v_res.wedding_id,
      v_owner.id,
      'GIFT_PURCHASED',
      'Gift marked purchased',
      format('%s marked "%s" as purchased.', v_guest_name, v_gift.name),
      jsonb_build_object('giftId', v_gift.id, 'reservationId', v_res.id)
    );
  END LOOP;

  RETURN v_res;
END;
$$;

-- ----------------------------------------------------------------------------
-- 4. Guest cancels their ACTIVE reservation (blocked once PURCHASED)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_reservation_atomic(
  p_reservation_id UUID,
  p_guest_member_id UUID
)
RETURNS public.gift_reservations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res public.gift_reservations%ROWTYPE;
  v_gift public.gifts%ROWTYPE;
  v_guest_name TEXT;
  v_owner RECORD;
BEGIN
  SELECT * INTO v_res
    FROM public.gift_reservations
   WHERE id = p_reservation_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESERVATION_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF v_res.guest_member_id <> p_guest_member_id THEN
    RAISE EXCEPTION 'FORBIDDEN_RESERVATION' USING ERRCODE = 'P0001';
  END IF;

  IF v_res.status = 'PURCHASED' THEN
    RAISE EXCEPTION 'PURCHASED_CANNOT_CANCEL' USING ERRCODE = 'P0001';
  END IF;

  IF v_res.status <> 'ACTIVE' THEN
    RAISE EXCEPTION 'INVALID_RESERVATION_STATE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.gift_reservations
     SET status = 'CANCELLED',
         cancelled_at = NOW()
   WHERE id = v_res.id
   RETURNING * INTO v_res;

  UPDATE public.gifts
     SET status = 'AVAILABLE'
   WHERE id = v_res.gift_id
   RETURNING * INTO v_gift;

  SELECT guest_name INTO v_guest_name
    FROM public.wedding_members
   WHERE id = p_guest_member_id;

  INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
  VALUES (
    v_res.wedding_id,
    p_guest_member_id,
    'RESERVATION_CANCELLED',
    'Reservation cancelled',
    format('You cancelled your reservation for "%s".', v_gift.name),
    jsonb_build_object('giftId', v_gift.id, 'reservationId', v_res.id)
  );

  FOR v_owner IN
    SELECT id
      FROM public.wedding_members
     WHERE wedding_id = v_res.wedding_id
       AND role = 'OWNER'
       AND status = 'ACTIVE'
  LOOP
    INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
    VALUES (
      v_res.wedding_id,
      v_owner.id,
      'RESERVATION_CANCELLED',
      'Reservation cancelled',
      format('%s cancelled their reservation for "%s".', v_guest_name, v_gift.name),
      jsonb_build_object('giftId', v_gift.id, 'reservationId', v_res.id)
    );
  END LOOP;

  RETURN v_res;
END;
$$;

-- ----------------------------------------------------------------------------
-- 5. Couple resets an ACTIVE or PURCHASED reservation back to AVAILABLE
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reset_reservation_by_couple_atomic(
  p_reservation_id UUID,
  p_owner_user_id UUID
)
RETURNS public.gift_reservations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_res public.gift_reservations%ROWTYPE;
  v_gift public.gifts%ROWTYPE;
BEGIN
  SELECT * INTO v_res
    FROM public.gift_reservations
   WHERE id = p_reservation_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'RESERVATION_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_wedding_owner_user(v_res.wedding_id, p_owner_user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_OWNER' USING ERRCODE = 'P0001';
  END IF;

  IF v_res.status NOT IN ('ACTIVE', 'PURCHASED') THEN
    RAISE EXCEPTION 'INVALID_RESERVATION_STATE' USING ERRCODE = 'P0001';
  END IF;

  UPDATE public.gift_reservations
     SET status = 'RESET_BY_COUPLE',
         reset_at = NOW(),
         reset_by = p_owner_user_id
   WHERE id = v_res.id
   RETURNING * INTO v_res;

  UPDATE public.gifts
     SET status = 'AVAILABLE'
   WHERE id = v_res.gift_id
   RETURNING * INTO v_gift;

  INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
  VALUES (
    v_res.wedding_id,
    v_res.guest_member_id,
    'RESERVATION_RESET',
    'Reservation reset by couple',
    format('The couple made "%s" available again in the registry.', v_gift.name),
    jsonb_build_object('giftId', v_gift.id, 'reservationId', v_res.id)
  );

  RETURN v_res;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. Couple marks a gift as RECEIVED (and its live reservation if present)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.mark_gift_received_atomic(
  p_gift_id UUID,
  p_owner_user_id UUID
)
RETURNS public.gifts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_gift public.gifts%ROWTYPE;
  v_res public.gift_reservations%ROWTYPE;
BEGIN
  SELECT * INTO v_gift
    FROM public.gifts
   WHERE id = p_gift_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'GIFT_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_wedding_owner_user(v_gift.wedding_id, p_owner_user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_OWNER' USING ERRCODE = 'P0001';
  END IF;

  SELECT * INTO v_res
    FROM public.gift_reservations
   WHERE gift_id = p_gift_id
     AND status IN ('ACTIVE', 'PURCHASED')
   FOR UPDATE;

  IF FOUND THEN
    UPDATE public.gift_reservations
       SET status = 'RECEIVED',
           received_at = NOW()
     WHERE id = v_res.id;
  END IF;

  UPDATE public.gifts
     SET status = 'RECEIVED'
   WHERE id = p_gift_id
   RETURNING * INTO v_gift;

  RETURN v_gift;
END;
$$;
