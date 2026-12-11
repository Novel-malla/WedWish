-- ============================================================================
-- WedWish — Phase 1: Row Level Security (RLS) Defense-in-Depth Policies
-- Express backend uses service_role after enforcing application authorization.
-- Direct anon/authenticated PostgREST access is tightly restricted.
-- ============================================================================

-- Enable RLS on all 9 tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guest_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wedding_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gift_suggestions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

-- Revoke broad direct access from anon role on all tables
REVOKE ALL ON TABLE
  public.users,
  public.weddings,
  public.guest_sessions,
  public.wedding_members,
  public.invitations,
  public.gifts,
  public.gift_reservations,
  public.gift_suggestions,
  public.notifications
FROM anon;

-- Helper function: checks whether current Supabase Auth user is an active OWNER
CREATE OR REPLACE FUNCTION public.is_wedding_owner(p_wedding_id UUID)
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
       AND wm.user_id = auth.uid()
       AND wm.role = 'OWNER'
       AND wm.status = 'ACTIVE'
  );
$$;

-- 1. users: couple user can only read/update their own profile row
CREATE POLICY users_select_own ON public.users
  FOR SELECT TO authenticated
  USING (id = auth.uid());

CREATE POLICY users_update_own ON public.users
  FOR UPDATE TO authenticated
  USING (id = auth.uid())
  WITH CHECK (id = auth.uid());

-- 2. weddings: only active owners can view/update/delete directly
CREATE POLICY weddings_owner_select ON public.weddings
  FOR SELECT TO authenticated
  USING (public.is_wedding_owner(id));

CREATE POLICY weddings_owner_update ON public.weddings
  FOR UPDATE TO authenticated
  USING (public.is_wedding_owner(id))
  WITH CHECK (public.is_wedding_owner(id));

-- 3. guest_sessions: ZERO direct access for anon/authenticated (service_role only)
-- (No policies defined => denied by default with RLS enabled)

-- 4. wedding_members: owners can see members of their weddings
CREATE POLICY wedding_members_owner_select ON public.wedding_members
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.is_wedding_owner(wedding_id));

-- 5. invitations: owners can read their wedding invitations
CREATE POLICY invitations_owner_select ON public.invitations
  FOR SELECT TO authenticated
  USING (public.is_wedding_owner(wedding_id));

-- 6. gifts: owners can read/manage gifts for their weddings
CREATE POLICY gifts_owner_all ON public.gifts
  FOR ALL TO authenticated
  USING (public.is_wedding_owner(wedding_id))
  WITH CHECK (public.is_wedding_owner(wedding_id));

-- 7. gift_reservations: owners can read reservations for their weddings
CREATE POLICY gift_reservations_owner_select ON public.gift_reservations
  FOR SELECT TO authenticated
  USING (public.is_wedding_owner(wedding_id));

-- 8. gift_suggestions: owners can read/update suggestions for their weddings
CREATE POLICY gift_suggestions_owner_select ON public.gift_suggestions
  FOR SELECT TO authenticated
  USING (public.is_wedding_owner(wedding_id));

-- 9. notifications: authenticated couple user can read/update notifications addressed to their member row
CREATE POLICY notifications_owner_select ON public.notifications
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.wedding_members wm
       WHERE wm.id = recipient_member_id
         AND wm.user_id = auth.uid()
         AND wm.status = 'ACTIVE'
    )
  );
