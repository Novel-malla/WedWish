import crypto from 'node:crypto';
import { env } from './config/env.js';
import { createApp } from './app.js';
import { createMockSupabase } from '../tests/setup/mockSupabase.js';

const seedDemoData = async (mockSupabase) => {
  const { supabaseAuth, tables } = mockSupabase;

  // 1. Seed couple owner account
  const { data: authData } = await supabaseAuth.auth.signUp({
    email: 'aarav@example.com',
    password: 'Password123',
    options: { data: { full_name: 'Aarav Sharma', phone: '+919876543210' } }
  });

  const ownerId = authData.user.id;
  const now = new Date().toISOString();

  tables.users.push({
    id: ownerId,
    email: 'aarav@example.com',
    full_name: 'Aarav Sharma',
    phone: '+919876543210',
    created_at: now,
    updated_at: now
  });

  // 2. Seed sample Indian wedding
  const weddingId = crypto.randomUUID();
  const inviteCode = 'aaravmeera26';
  const ownerMemberId = crypto.randomUUID();

  tables.weddings.push({
    id: weddingId,
    wedding_name: "Aarav & Meera's Wedding",
    partner_1_name: 'Aarav Sharma',
    partner_2_name: 'Meera Kapoor',
    wedding_date: '2026-12-20',
    wedding_location: 'Jaipur, Rajasthan',
    description:
      'Your presence at our wedding is the greatest gift! If you would like to bless us with something for our new home, browse our wishlist below.',
    cover_image_url: null,
    invitation_code: inviteCode,
    invitations_enabled: true,
    reservation_expiry_days: 7,
    currency: 'INR',
    timezone: 'Asia/Kolkata',
    created_by: ownerId,
    created_at: now,
    updated_at: now
  });

  tables.wedding_members.push({
    id: ownerMemberId,
    wedding_id: weddingId,
    role: 'OWNER',
    user_id: ownerId,
    guest_session_id: null,
    status: 'ACTIVE',
    joined_at: now
  });

  tables.invitations.push({
    id: crypto.randomUUID(),
    wedding_id: weddingId,
    invite_type: 'GUEST',
    code: inviteCode,
    is_active: true,
    expires_at: null,
    created_by: ownerId,
    created_at: now
  });

  // 3. Seed sample gifts
  tables.gifts.push(
    {
      id: crypto.randomUUID(),
      wedding_id: weddingId,
      name: 'Philips Digital Air Fryer XL',
      description: 'Matte black 6.2L model for healthy everyday cooking.',
      category: 'Kitchen appliances',
      image_url: null,
      product_url: 'https://www.amazon.in',
      estimated_price: 8999,
      currency: 'INR',
      priority: 'HIGH',
      quantity: 1,
      status: 'AVAILABLE',
      source_suggestion_id: null,
      created_at: now,
      updated_at: now
    },
    {
      id: crypto.randomUUID(),
      wedding_id: weddingId,
      name: 'Jaipur Block-Print Cotton Quilt Set',
      description: 'King size organic cotton bedding in sage & ivory.',
      category: 'Home decoration',
      image_url: null,
      product_url: null,
      estimated_price: 4500,
      currency: 'INR',
      priority: 'MEDIUM',
      quantity: 1,
      status: 'AVAILABLE',
      source_suggestion_id: null,
      created_at: now,
      updated_at: now
    },
    {
      id: crypto.randomUUID(),
      wedding_id: weddingId,
      name: 'Sony HT-S20R 5.1ch Soundbar',
      description: 'Home theatre soundbar for movie nights.',
      category: 'Electronics',
      image_url: null,
      product_url: null,
      estimated_price: 17990,
      currency: 'INR',
      priority: 'LOW',
      quantity: 1,
      status: 'AVAILABLE',
      source_suggestion_id: null,
      created_at: now,
      updated_at: now
    },
    {
      id: crypto.randomUUID(),
      wedding_id: weddingId,
      name: 'Mokobara Cabin Luggage Set',
      description: 'Hardshell cabin suitcase in sage green.',
      category: 'Travel',
      image_url: null,
      product_url: null,
      estimated_price: 6999,
      currency: 'INR',
      priority: 'HIGH',
      quantity: 1,
      status: 'AVAILABLE',
      source_suggestion_id: null,
      created_at: now,
      updated_at: now
    }
  );
};

const mockSupabase = createMockSupabase();
await seedDemoData(mockSupabase);

const app = createApp({ supabase: mockSupabase, disableRateLimit: false });

app.listen(env.port, () => {
  console.log(`\nWedWish LOCAL IN-MEMORY DEMO API running at http://localhost:${env.port}`);
  console.log('Note: Data is stored in memory for local preview and resets on restart.\n');
  console.log('Demo Couple Login : aarav@example.com / Password123');
  console.log('Demo Guest Invite : http://localhost:5173/wedding/aaravmeera26\n');
});
