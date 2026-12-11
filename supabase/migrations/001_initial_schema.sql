-- ============================================================================
-- WedWish — Phase 1: Initial Database Schema & Integrity Constraints
-- Target: PostgreSQL 15+ (Supabase)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ----------------------------------------------------------------------------
-- Helper: auto-update updated_at column
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- ----------------------------------------------------------------------------
-- 1. users (Couple profile records synced with Supabase auth.users)
-- ----------------------------------------------------------------------------
CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL CHECK (char_length(trim(full_name)) BETWEEN 1 AND 120),
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_users_email_lowercase CHECK (email = lower(trim(email)))
);

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Sync new Supabase Auth signups automatically (safe no-op on conflict)
CREATE OR REPLACE FUNCTION public.handle_new_auth_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.users (id, email, full_name, phone)
  VALUES (
    NEW.id,
    lower(trim(NEW.email)),
    COALESCE(NULLIF(trim(NEW.raw_user_meta_data ->> 'full_name'), ''), split_part(NEW.email, '@', 1)),
    NULLIF(trim(NEW.raw_user_meta_data ->> 'phone'), '')
  )
  ON CONFLICT (id) DO NOTHING;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_auth_user();

-- ----------------------------------------------------------------------------
-- 2. weddings
-- ----------------------------------------------------------------------------
CREATE TABLE public.weddings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_name TEXT NOT NULL CHECK (char_length(trim(wedding_name)) BETWEEN 2 AND 150),
  partner_1_name TEXT NOT NULL CHECK (char_length(trim(partner_1_name)) BETWEEN 1 AND 120),
  partner_2_name TEXT NOT NULL CHECK (char_length(trim(partner_2_name)) BETWEEN 1 AND 120),
  wedding_date DATE NOT NULL,
  wedding_location TEXT NOT NULL CHECK (char_length(trim(wedding_location)) BETWEEN 2 AND 200),
  description TEXT,
  cover_image_url TEXT,
  invitation_code TEXT NOT NULL UNIQUE CHECK (char_length(invitation_code) >= 8),
  invitations_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  reservation_expiry_days INTEGER NOT NULL DEFAULT 7 CHECK (reservation_expiry_days BETWEEN 1 AND 60),
  currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  created_by UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_weddings_created_by ON public.weddings (created_by);
CREATE INDEX idx_weddings_invitation_code ON public.weddings (invitation_code);

CREATE TRIGGER trg_weddings_updated_at
  BEFORE UPDATE ON public.weddings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. guest_sessions (Account-free browser sessions via SHA-256 token hashes)
-- ----------------------------------------------------------------------------
CREATE TABLE public.guest_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  token_hash TEXT NOT NULL UNIQUE CHECK (char_length(token_hash) = 64),
  display_name TEXT NOT NULL CHECK (char_length(trim(display_name)) BETWEEN 1 AND 120),
  phone TEXT,
  email TEXT,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_guest_sessions_expires_at ON public.guest_sessions (expires_at)
  WHERE revoked_at IS NULL;

-- ----------------------------------------------------------------------------
-- 4. wedding_members (Couple OWNERs & joined GUESTs)
-- ----------------------------------------------------------------------------
CREATE TABLE public.wedding_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_id UUID NOT NULL REFERENCES public.weddings(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'GUEST')),
  user_id UUID REFERENCES public.users(id) ON DELETE CASCADE,
  guest_session_id UUID REFERENCES public.guest_sessions(id) ON DELETE CASCADE,
  guest_name TEXT,
  guest_phone TEXT,
  guest_email TEXT,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'REMOVED')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  removed_at TIMESTAMPTZ,
  CONSTRAINT chk_wedding_member_actor CHECK (
    (role = 'OWNER' AND user_id IS NOT NULL AND guest_session_id IS NULL)
    OR
    (role = 'GUEST' AND guest_session_id IS NOT NULL AND user_id IS NULL AND char_length(trim(COALESCE(guest_name, ''))) >= 1)
  )
);

CREATE UNIQUE INDEX uq_wedding_owner_user
  ON public.wedding_members (wedding_id, user_id)
  WHERE user_id IS NOT NULL;

CREATE UNIQUE INDEX uq_wedding_guest_session
  ON public.wedding_members (wedding_id, guest_session_id)
  WHERE guest_session_id IS NOT NULL;

CREATE INDEX idx_wedding_members_wedding_role ON public.wedding_members (wedding_id, role, status);
CREATE INDEX idx_wedding_members_user_id ON public.wedding_members (user_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_wedding_members_guest_session_id ON public.wedding_members (guest_session_id) WHERE guest_session_id IS NOT NULL;

-- Enforce at most 2 active couple owners per wedding
CREATE OR REPLACE FUNCTION public.enforce_max_two_owners()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_owner_count INTEGER;
BEGIN
  IF NEW.role = 'OWNER' AND NEW.status = 'ACTIVE' THEN
    SELECT COUNT(*)
      INTO v_owner_count
      FROM public.wedding_members
     WHERE wedding_id = NEW.wedding_id
       AND role = 'OWNER'
       AND status = 'ACTIVE'
       AND id <> NEW.id;

    IF v_owner_count >= 2 THEN
      RAISE EXCEPTION 'A wedding can have at most 2 active couple owners'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_max_two_owners
  BEFORE INSERT OR UPDATE ON public.wedding_members
  FOR EACH ROW EXECUTE FUNCTION public.enforce_max_two_owners();

-- ----------------------------------------------------------------------------
-- 5. invitations (Guest links & single-use Partner co-owner invites)
-- ----------------------------------------------------------------------------
CREATE TABLE public.invitations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_id UUID NOT NULL REFERENCES public.weddings(id) ON DELETE CASCADE,
  invite_type TEXT NOT NULL CHECK (invite_type IN ('GUEST', 'PARTNER')),
  code TEXT NOT NULL UNIQUE CHECK (char_length(code) >= 8),
  invited_email TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  expires_at TIMESTAMPTZ,
  used_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  used_at TIMESTAMPTZ,
  created_by UUID NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_invitations_wedding_type ON public.invitations (wedding_id, invite_type, is_active);

-- ----------------------------------------------------------------------------
-- 6. gifts
-- ----------------------------------------------------------------------------
CREATE TABLE public.gifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_id UUID NOT NULL REFERENCES public.weddings(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 180),
  description TEXT,
  category TEXT NOT NULL CHECK (
    category IN (
      'Electronics',
      'Kitchen appliances',
      'Home furniture',
      'Home decoration',
      'Kitchenware',
      'Travel',
      'Experiences',
      'Personal accessories',
      'Other'
    )
  ),
  image_url TEXT,
  product_url TEXT,
  estimated_price NUMERIC(12, 2) CHECK (estimated_price IS NULL OR estimated_price >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  priority TEXT NOT NULL DEFAULT 'MEDIUM' CHECK (priority IN ('HIGH', 'MEDIUM', 'LOW')),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
  status TEXT NOT NULL DEFAULT 'AVAILABLE' CHECK (status IN ('AVAILABLE', 'RESERVED', 'PURCHASED', 'RECEIVED')),
  source_suggestion_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_gifts_wedding_status ON public.gifts (wedding_id, status);
CREATE INDEX idx_gifts_wedding_category ON public.gifts (wedding_id, category);

CREATE TRIGGER trg_gifts_updated_at
  BEFORE UPDATE ON public.gifts
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. gift_reservations (Logically separate reservation lifecycle + audit log)
-- ----------------------------------------------------------------------------
CREATE TABLE public.gift_reservations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_id UUID NOT NULL REFERENCES public.gifts(id) ON DELETE CASCADE,
  wedding_id UUID NOT NULL REFERENCES public.weddings(id) ON DELETE CASCADE,
  guest_member_id UUID NOT NULL REFERENCES public.wedding_members(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (
    status IN ('ACTIVE', 'PURCHASED', 'RECEIVED', 'CANCELLED', 'EXPIRED', 'RESET_BY_COUPLE')
  ),
  reserved_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  expiry_warning_sent_at TIMESTAMPTZ,
  purchased_at TIMESTAMPTZ,
  received_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  expired_at TIMESTAMPTZ,
  reset_at TIMESTAMPTZ,
  reset_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  status_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_reservation_timestamps CHECK (
    (status = 'ACTIVE' AND purchased_at IS NULL AND received_at IS NULL AND cancelled_at IS NULL AND expired_at IS NULL AND reset_at IS NULL)
    OR
    (status = 'PURCHASED' AND purchased_at IS NOT NULL AND received_at IS NULL AND cancelled_at IS NULL AND expired_at IS NULL AND reset_at IS NULL)
    OR
    (status = 'RECEIVED' AND received_at IS NOT NULL AND cancelled_at IS NULL AND expired_at IS NULL AND reset_at IS NULL)
    OR
    (status = 'CANCELLED' AND cancelled_at IS NOT NULL)
    OR
    (status = 'EXPIRED' AND expired_at IS NOT NULL)
    OR
    (status = 'RESET_BY_COUPLE' AND reset_at IS NOT NULL AND reset_by IS NOT NULL)
  )
);

-- Only ONE live reservation allowed per gift; historical terminal rows preserved
CREATE UNIQUE INDEX uq_gift_one_live_reservation
  ON public.gift_reservations (gift_id)
  WHERE status IN ('ACTIVE', 'PURCHASED', 'RECEIVED');

CREATE INDEX idx_reservations_wedding_status ON public.gift_reservations (wedding_id, status);
CREATE INDEX idx_reservations_guest_member ON public.gift_reservations (guest_member_id, status);
CREATE INDEX idx_reservations_active_expiry ON public.gift_reservations (expires_at) WHERE status = 'ACTIVE';

CREATE TRIGGER trg_gift_reservations_updated_at
  BEFORE UPDATE ON public.gift_reservations
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- Enforce valid reservation state machine & append immutable status_history
CREATE OR REPLACE FUNCTION public.enforce_reservation_lifecycle()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'ACTIVE' THEN
      RAISE EXCEPTION 'New reservations must start in ACTIVE status'
        USING ERRCODE = '23514';
    END IF;

    IF jsonb_array_length(NEW.status_history) = 0 THEN
      NEW.status_history := jsonb_build_array(
        jsonb_build_object(
          'from_status', NULL,
          'to_status', NEW.status,
          'at', NOW()
        )
      );
    END IF;

    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status = 'ACTIVE' AND NEW.status NOT IN ('PURCHASED', 'RECEIVED', 'CANCELLED', 'EXPIRED', 'RESET_BY_COUPLE') THEN
      RAISE EXCEPTION 'Invalid reservation transition from ACTIVE to %', NEW.status
        USING ERRCODE = '23514';
    ELSIF OLD.status = 'PURCHASED' AND NEW.status NOT IN ('RECEIVED', 'RESET_BY_COUPLE') THEN
      RAISE EXCEPTION 'Invalid reservation transition from PURCHASED to %', NEW.status
        USING ERRCODE = '23514';
    ELSIF OLD.status IN ('RECEIVED', 'CANCELLED', 'EXPIRED', 'RESET_BY_COUPLE') THEN
      RAISE EXCEPTION 'Terminal reservation status % cannot transition to %', OLD.status, NEW.status
        USING ERRCODE = '23514';
    END IF;

    NEW.status_history := COALESCE(OLD.status_history, '[]'::jsonb) || jsonb_build_array(
      jsonb_build_object(
        'from_status', OLD.status,
        'to_status', NEW.status,
        'at', NOW()
      )
    );
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_reservation_lifecycle_audit
  BEFORE INSERT OR UPDATE ON public.gift_reservations
  FOR EACH ROW EXECUTE FUNCTION public.enforce_reservation_lifecycle();

-- Cross-table deferred consistency trigger between gifts.status and gift_reservations.status
CREATE OR REPLACE FUNCTION public.verify_gift_reservation_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_gift_id UUID;
  v_gift_status TEXT;
  v_gift_wedding_id UUID;
  v_member_wedding_id UUID;
  v_member_role TEXT;
  v_active_count INTEGER;
  v_purchased_count INTEGER;
  v_received_count INTEGER;
  v_live_count INTEGER;
BEGIN
  IF TG_TABLE_NAME = 'gifts' THEN
    v_gift_id := COALESCE(NEW.id, OLD.id);
  ELSE
    v_gift_id := COALESCE(NEW.gift_id, OLD.gift_id);
  END IF;

  SELECT status, wedding_id
    INTO v_gift_status, v_gift_wedding_id
    FROM public.gifts
   WHERE id = v_gift_id;

  -- If gift was deleted in this transaction, cascade cleanup handles child rows
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  -- Verify reservation belongs to same wedding and a GUEST member
  IF TG_TABLE_NAME = 'gift_reservations' AND TG_OP IN ('INSERT', 'UPDATE') THEN
    IF NEW.wedding_id <> v_gift_wedding_id THEN
      RAISE EXCEPTION 'Reservation wedding_id does not match gift wedding_id'
        USING ERRCODE = '23514';
    END IF;

    SELECT wedding_id, role
      INTO v_member_wedding_id, v_member_role
      FROM public.wedding_members
     WHERE id = NEW.guest_member_id;

    IF NOT FOUND OR v_member_wedding_id <> v_gift_wedding_id OR v_member_role <> 'GUEST' THEN
      RAISE EXCEPTION 'Reservation guest_member_id must be a GUEST belonging to the same wedding'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  SELECT
    COUNT(*) FILTER (WHERE status = 'ACTIVE'),
    COUNT(*) FILTER (WHERE status = 'PURCHASED'),
    COUNT(*) FILTER (WHERE status = 'RECEIVED'),
    COUNT(*) FILTER (WHERE status IN ('ACTIVE', 'PURCHASED', 'RECEIVED'))
    INTO v_active_count, v_purchased_count, v_received_count, v_live_count
    FROM public.gift_reservations
   WHERE gift_id = v_gift_id;

  IF v_gift_status = 'AVAILABLE' AND v_live_count <> 0 THEN
    RAISE EXCEPTION 'Gift % is AVAILABLE but has % live reservation(s)', v_gift_id, v_live_count
      USING ERRCODE = '23514';
  ELSIF v_gift_status = 'RESERVED' AND NOT (v_active_count = 1 AND v_live_count = 1) THEN
    RAISE EXCEPTION 'Gift % is RESERVED without exactly one ACTIVE reservation', v_gift_id
      USING ERRCODE = '23514';
  ELSIF v_gift_status = 'PURCHASED' AND NOT (v_purchased_count = 1 AND v_live_count = 1) THEN
    RAISE EXCEPTION 'Gift % is PURCHASED without exactly one PURCHASED reservation', v_gift_id
      USING ERRCODE = '23514';
  ELSIF v_gift_status = 'RECEIVED' AND NOT ((v_received_count = 1 AND v_live_count = 1) OR v_live_count = 0) THEN
    RAISE EXCEPTION 'Gift % is RECEIVED with inconsistent reservation state', v_gift_id
      USING ERRCODE = '23514';
  END IF;

  RETURN NULL;
END;
$$;

CREATE CONSTRAINT TRIGGER trg_gifts_consistency
  AFTER INSERT OR UPDATE OR DELETE ON public.gifts
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.verify_gift_reservation_consistency();

CREATE CONSTRAINT TRIGGER trg_reservations_consistency
  AFTER INSERT OR UPDATE OR DELETE ON public.gift_reservations
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.verify_gift_reservation_consistency();

-- ----------------------------------------------------------------------------
-- 8. gift_suggestions
-- ----------------------------------------------------------------------------
CREATE TABLE public.gift_suggestions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_id UUID NOT NULL REFERENCES public.weddings(id) ON DELETE CASCADE,
  guest_member_id UUID NOT NULL REFERENCES public.wedding_members(id) ON DELETE CASCADE,
  gift_name TEXT NOT NULL CHECK (char_length(trim(gift_name)) BETWEEN 1 AND 180),
  normalized_name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL DEFAULT 'Other' CHECK (
    category IN (
      'Electronics',
      'Kitchen appliances',
      'Home furniture',
      'Home decoration',
      'Kitchenware',
      'Travel',
      'Experiences',
      'Personal accessories',
      'Other'
    )
  ),
  image_url TEXT,
  product_url TEXT,
  estimated_price NUMERIC(12, 2) CHECK (estimated_price IS NULL OR estimated_price >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR' CHECK (currency ~ '^[A-Z]{3}$'),
  approval_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (approval_status IN ('PENDING', 'APPROVED', 'REJECTED')),
  reviewed_by UUID REFERENCES public.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  created_gift_id UUID REFERENCES public.gifts(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX uq_pending_suggestion_name
  ON public.gift_suggestions (wedding_id, normalized_name)
  WHERE approval_status = 'PENDING';

CREATE INDEX idx_suggestions_wedding_status ON public.gift_suggestions (wedding_id, approval_status);
CREATE INDEX idx_suggestions_guest_member ON public.gift_suggestions (guest_member_id);

CREATE TRIGGER trg_gift_suggestions_updated_at
  BEFORE UPDATE ON public.gift_suggestions
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.gifts
  ADD CONSTRAINT fk_gifts_source_suggestion
  FOREIGN KEY (source_suggestion_id)
  REFERENCES public.gift_suggestions(id)
  ON DELETE SET NULL;

-- ----------------------------------------------------------------------------
-- 9. notifications
-- ----------------------------------------------------------------------------
CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wedding_id UUID NOT NULL REFERENCES public.weddings(id) ON DELETE CASCADE,
  recipient_member_id UUID NOT NULL REFERENCES public.wedding_members(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (
    type IN (
      'GUEST_JOINED',
      'GIFT_RESERVED',
      'GIFT_PURCHASED',
      'RESERVATION_CANCELLED',
      'RESERVATION_EXPIRED',
      'RESERVATION_RESET',
      'RESERVATION_EXPIRING',
      'SUGGESTION_RECEIVED',
      'SUGGESTION_APPROVED',
      'SUGGESTION_REJECTED'
    )
  ),
  title TEXT NOT NULL CHECK (char_length(trim(title)) BETWEEN 1 AND 180),
  message TEXT NOT NULL CHECK (char_length(trim(message)) BETWEEN 1 AND 500),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_notifications_recipient_unread
  ON public.notifications (recipient_member_id, is_read, created_at DESC);
CREATE INDEX idx_notifications_wedding_created
  ON public.notifications (wedding_id, created_at DESC);
