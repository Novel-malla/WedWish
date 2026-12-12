-- ============================================================================
-- WedWish — Phase 8 Hotfix: Explicit service_role Grants
-- Target: PostgreSQL 15+ (Supabase)
-- Fixes 42501 "permission denied for table ..." when tables were created in
-- contexts without default service_role grants.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO service_role, authenticated;

GRANT ALL ON TABLE
  public.users,
  public.weddings,
  public.guest_sessions,
  public.wedding_members,
  public.invitations,
  public.gifts,
  public.gift_reservations,
  public.gift_suggestions,
  public.notifications
TO service_role;

GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO service_role;
GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO service_role;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO service_role;
