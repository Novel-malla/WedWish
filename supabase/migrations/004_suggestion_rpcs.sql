-- ============================================================================
-- WedWish — Phase 6: Atomic Gift Suggestion Approval & Rejection RPCs
-- Target: PostgreSQL 15+ (Supabase)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.approve_gift_suggestion_atomic(
  p_suggestion_id UUID,
  p_owner_user_id UUID,
  p_name TEXT DEFAULT NULL,
  p_description TEXT DEFAULT NULL,
  p_category TEXT DEFAULT NULL,
  p_estimated_price NUMERIC DEFAULT NULL,
  p_priority TEXT DEFAULT 'MEDIUM',
  p_quantity INTEGER DEFAULT 1
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sug public.gift_suggestions%ROWTYPE;
  v_gift public.gifts%ROWTYPE;
  v_owner RECORD;
  v_final_name TEXT;
BEGIN
  SELECT * INTO v_sug
    FROM public.gift_suggestions
   WHERE id = p_suggestion_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUGGESTION_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_wedding_owner_user(v_sug.wedding_id, p_owner_user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_OWNER' USING ERRCODE = 'P0001';
  END IF;

  IF v_sug.approval_status <> 'PENDING' THEN
    RAISE EXCEPTION 'SUGGESTION_ALREADY_REVIEWED' USING ERRCODE = 'P0001';
  END IF;

  v_final_name := COALESCE(NULLIF(trim(p_name), ''), v_sug.gift_name);

  INSERT INTO public.gifts (
    wedding_id,
    name,
    description,
    category,
    image_url,
    product_url,
    estimated_price,
    currency,
    priority,
    quantity,
    status,
    source_suggestion_id
  )
  VALUES (
    v_sug.wedding_id,
    v_final_name,
    COALESCE(p_description, v_sug.description),
    COALESCE(NULLIF(trim(p_category), ''), v_sug.category, 'Other'),
    v_sug.image_url,
    v_sug.product_url,
    COALESCE(p_estimated_price, v_sug.estimated_price),
    v_sug.currency,
    COALESCE(NULLIF(trim(p_priority), ''), 'MEDIUM'),
    COALESCE(p_quantity, 1),
    'AVAILABLE',
    v_sug.id
  )
  RETURNING * INTO v_gift;

  UPDATE public.gift_suggestions
     SET approval_status = 'APPROVED',
         reviewed_by = p_owner_user_id,
         reviewed_at = NOW(),
         created_gift_id = v_gift.id
   WHERE id = v_sug.id
   RETURNING * INTO v_sug;

  -- Notify suggesting guest
  INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
  VALUES (
    v_sug.wedding_id,
    v_sug.guest_member_id,
    'SUGGESTION_APPROVED',
    'Gift suggestion approved',
    format('Your suggestion "%s" was approved and added to the wedding registry!', v_gift.name),
    jsonb_build_object('suggestionId', v_sug.id, 'giftId', v_gift.id)
  );

  -- Notify couple owners
  FOR v_owner IN
    SELECT id
      FROM public.wedding_members
     WHERE wedding_id = v_sug.wedding_id
       AND role = 'OWNER'
       AND status = 'ACTIVE'
  LOOP
    INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
    VALUES (
      v_sug.wedding_id,
      v_owner.id,
      'SUGGESTION_APPROVED',
      'Gift suggestion approved',
      format('Suggestion "%s" was approved and added to the wishlist.', v_gift.name),
      jsonb_build_object('suggestionId', v_sug.id, 'giftId', v_gift.id)
    );
  END LOOP;

  RETURN jsonb_build_object(
    'suggestion', to_jsonb(v_sug),
    'gift', to_jsonb(v_gift)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.reject_gift_suggestion_atomic(
  p_suggestion_id UUID,
  p_owner_user_id UUID,
  p_rejection_reason TEXT DEFAULT NULL
)
RETURNS public.gift_suggestions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sug public.gift_suggestions%ROWTYPE;
  v_owner RECORD;
  v_reason TEXT;
BEGIN
  SELECT * INTO v_sug
    FROM public.gift_suggestions
   WHERE id = p_suggestion_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'SUGGESTION_NOT_FOUND' USING ERRCODE = 'P0001';
  END IF;

  IF NOT public.is_wedding_owner_user(v_sug.wedding_id, p_owner_user_id) THEN
    RAISE EXCEPTION 'FORBIDDEN_OWNER' USING ERRCODE = 'P0001';
  END IF;

  IF v_sug.approval_status <> 'PENDING' THEN
    RAISE EXCEPTION 'SUGGESTION_ALREADY_REVIEWED' USING ERRCODE = 'P0001';
  END IF;

  v_reason := NULLIF(trim(COALESCE(p_rejection_reason, '')), '');

  UPDATE public.gift_suggestions
     SET approval_status = 'REJECTED',
         reviewed_by = p_owner_user_id,
         reviewed_at = NOW(),
         rejection_reason = v_reason
   WHERE id = v_sug.id
   RETURNING * INTO v_sug;

  INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
  VALUES (
    v_sug.wedding_id,
    v_sug.guest_member_id,
    'SUGGESTION_REJECTED',
    'Gift suggestion declined',
    CASE
      WHEN v_reason IS NOT NULL THEN format('Your suggestion "%s" was not added: %s', v_sug.gift_name, v_reason)
      ELSE format('Your suggestion "%s" was not added to the registry.', v_sug.gift_name)
    END,
    jsonb_build_object('suggestionId', v_sug.id)
  );

  FOR v_owner IN
    SELECT id
      FROM public.wedding_members
     WHERE wedding_id = v_sug.wedding_id
       AND role = 'OWNER'
       AND status = 'ACTIVE'
  LOOP
    INSERT INTO public.notifications (wedding_id, recipient_member_id, type, title, message, metadata)
    VALUES (
      v_sug.wedding_id,
      v_owner.id,
      'SUGGESTION_REJECTED',
      'Gift suggestion declined',
      format('Suggestion "%s" was declined.', v_sug.gift_name),
      jsonb_build_object('suggestionId', v_sug.id)
    );
  END LOOP;

  RETURN v_sug;
END;
$$;
