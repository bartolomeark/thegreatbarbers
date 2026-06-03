-- The Great Barbers — initial schema
-- Run in Supabase SQL Editor or via supabase db push

CREATE TYPE user_role AS ENUM ('client', 'barber', 'head');
CREATE TYPE appointment_status AS ENUM (
  'pending_deposit',
  'confirmed',
  'completed',
  'cancelled',
  'rescheduled',
  'no_show'
);
CREATE TYPE emergency_status AS ENUM ('pending', 'approved', 'declined');

CREATE TABLE shop_settings (
  id INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  service_price_cents INT NOT NULL DEFAULT 50000,
  deposit_percent INT NOT NULL DEFAULT 50,
  min_reschedule_days INT NOT NULL DEFAULT 3,
  slot_minutes INT NOT NULL DEFAULT 30,
  work_start_hour INT NOT NULL DEFAULT 9,
  work_end_hour INT NOT NULL DEFAULT 18,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO shop_settings (id) VALUES (1);

CREATE TABLE profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role user_role NOT NULL DEFAULT 'client',
  full_name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE barbers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  profile_id UUID NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  display_name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT true,
  bio TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE appointments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES barbers(id),
  client_profile_id UUID REFERENCES profiles(id) ON DELETE SET NULL,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ NOT NULL,
  status appointment_status NOT NULL DEFAULT 'pending_deposit',
  deposit_amount_cents INT NOT NULL,
  deposit_paid_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  cancel_reason TEXT,
  reschedule_of UUID REFERENCES appointments(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Prevent double-booking same barber + time (active appointments only)
CREATE UNIQUE INDEX appointments_barber_slot_unique
  ON appointments (barber_id, scheduled_at)
  WHERE status IN ('pending_deposit', 'confirmed');

-- Prevent duplicate: same name + phone + exact slot
CREATE UNIQUE INDEX appointments_client_duplicate
  ON appointments (lower(trim(client_name)), client_phone, scheduled_at)
  WHERE status IN ('pending_deposit', 'confirmed');

CREATE TABLE client_barber_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES barbers(id),
  client_profile_id UUID REFERENCES profiles(id),
  client_name TEXT NOT NULL,
  stars INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE barber_client_ratings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  appointment_id UUID NOT NULL UNIQUE REFERENCES appointments(id) ON DELETE CASCADE,
  barber_id UUID NOT NULL REFERENCES barbers(id),
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL,
  stars INT NOT NULL CHECK (stars BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE walk_in_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES barbers(id),
  token_date DATE NOT NULL DEFAULT (CURRENT_DATE AT TIME ZONE 'Asia/Manila')::date,
  token_count INT NOT NULL DEFAULT 0 CHECK (token_count >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (barber_id, token_date)
);

CREATE TABLE daily_barber_counts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES barbers(id),
  count_date DATE NOT NULL,
  online_completed INT NOT NULL DEFAULT 0,
  walk_in_tokens_reported INT NOT NULL DEFAULT 0,
  walk_in_tokens_verified INT,
  head_notes TEXT,
  verified_by UUID REFERENCES profiles(id),
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (barber_id, count_date)
);

CREATE TABLE emergency_cancellations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  barber_id UUID NOT NULL REFERENCES barbers(id),
  appointment_id UUID NOT NULL REFERENCES appointments(id),
  reason TEXT NOT NULL,
  status emergency_status NOT NULL DEFAULT 'pending',
  head_decision_notes TEXT,
  decided_by UUID REFERENCES profiles(id),
  decided_at TIMESTAMPTZ,
  refund_amount_cents INT,
  refund_processed BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE head_broadcasts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  message TEXT NOT NULL,
  target_date DATE NOT NULL,
  created_by UUID NOT NULL REFERENCES profiles(id),
  sent_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE broadcast_deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  broadcast_id UUID NOT NULL REFERENCES head_broadcasts(id) ON DELETE CASCADE,
  appointment_id UUID NOT NULL REFERENCES appointments(id),
  client_phone TEXT NOT NULL,
  client_name TEXT NOT NULL,
  delivery_status TEXT NOT NULL DEFAULT 'queued'
);

-- Updated_at trigger
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER appointments_updated_at
  BEFORE UPDATE ON appointments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Suggest next available slot for a barber on a given day
CREATE OR REPLACE FUNCTION suggest_next_slot(
  p_barber_id UUID,
  p_preferred TIMESTAMPTZ
)
RETURNS TIMESTAMPTZ
LANGUAGE plpgsql
AS $$
DECLARE
  v_settings shop_settings%ROWTYPE;
  v_day DATE;
  v_hour INT;
  v_min INT;
  v_candidate TIMESTAMPTZ;
  v_end TIMESTAMPTZ;
  v_found TIMESTAMPTZ;
BEGIN
  SELECT * INTO v_settings FROM shop_settings WHERE id = 1;
  v_day := (p_preferred AT TIME ZONE 'UTC')::date;
  v_candidate := date_trunc('day', p_preferred)
    + (v_settings.work_start_hour || ' hours')::interval;

  v_end := date_trunc('day', p_preferred)
    + (v_settings.work_end_hour || ' hours')::interval;

  WHILE v_candidate < v_end LOOP
    IF v_candidate >= p_preferred
       AND NOT EXISTS (
         SELECT 1 FROM appointments a
         WHERE a.barber_id = p_barber_id
           AND a.scheduled_at = v_candidate
           AND a.status IN ('pending_deposit', 'confirmed')
       )
    THEN
      RETURN v_candidate;
    END IF;
    v_candidate := v_candidate + (v_settings.slot_minutes || ' minutes')::interval;
  END LOOP;

  -- Try next day
  RETURN suggest_next_slot(
    p_barber_id,
    (v_day + 1)::timestamptz + (v_settings.work_start_hour || ' hours')::interval
  );
END;
$$;

-- RLS
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE barbers ENABLE ROW LEVEL SECURITY;
ALTER TABLE appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE client_barber_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE barber_client_ratings ENABLE ROW LEVEL SECURITY;
ALTER TABLE walk_in_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_barber_counts ENABLE ROW LEVEL SECURITY;
ALTER TABLE emergency_cancellations ENABLE ROW LEVEL SECURITY;
ALTER TABLE head_broadcasts ENABLE ROW LEVEL SECURITY;
ALTER TABLE broadcast_deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE shop_settings ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.user_role()
RETURNS user_role
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT role FROM profiles WHERE id = auth.uid();
$$;

-- Profiles
CREATE POLICY profiles_select ON profiles FOR SELECT TO authenticated
  USING (true);
CREATE POLICY profiles_update_own ON profiles FOR UPDATE TO authenticated
  USING (id = auth.uid());
CREATE POLICY profiles_insert_own ON profiles FOR INSERT TO authenticated
  WITH CHECK (id = auth.uid());

-- Barbers: public read active
CREATE POLICY barbers_select ON barbers FOR SELECT TO authenticated, anon
  USING (is_active = true OR profile_id = auth.uid() OR user_role() = 'head');

-- Appointments
CREATE POLICY appointments_select ON appointments FOR SELECT TO authenticated
  USING (
    client_profile_id = auth.uid()
    OR barber_id IN (SELECT id FROM barbers WHERE profile_id = auth.uid())
    OR user_role() = 'head'
  );
CREATE POLICY appointments_insert ON appointments FOR INSERT TO authenticated, anon
  WITH CHECK (true);
CREATE POLICY appointments_update ON appointments FOR UPDATE TO authenticated
  USING (
    client_profile_id = auth.uid()
    OR barber_id IN (SELECT id FROM barbers WHERE profile_id = auth.uid())
    OR user_role() = 'head'
  );

-- Ratings
CREATE POLICY client_ratings_all ON client_barber_ratings FOR ALL TO authenticated
  USING (client_profile_id = auth.uid() OR user_role() IN ('barber', 'head'));
CREATE POLICY barber_ratings_all ON barber_client_ratings FOR ALL TO authenticated
  USING (
    barber_id IN (SELECT id FROM barbers WHERE profile_id = auth.uid())
    OR user_role() = 'head'
  );

-- Walk-in tokens (barber own)
CREATE POLICY walk_in_barber ON walk_in_tokens FOR ALL TO authenticated
  USING (barber_id IN (SELECT id FROM barbers WHERE profile_id = auth.uid()) OR user_role() = 'head');

-- Daily counts
CREATE POLICY daily_counts ON daily_barber_counts FOR ALL TO authenticated
  USING (user_role() = 'head' OR barber_id IN (SELECT id FROM barbers WHERE profile_id = auth.uid()));

-- Emergency
CREATE POLICY emergency ON emergency_cancellations FOR ALL TO authenticated
  USING (
    user_role() = 'head'
    OR barber_id IN (SELECT id FROM barbers WHERE profile_id = auth.uid())
  );

-- Head broadcasts
CREATE POLICY broadcasts ON head_broadcasts FOR ALL TO authenticated
  USING (user_role() = 'head');
CREATE POLICY broadcast_deliveries ON broadcast_deliveries FOR ALL TO authenticated
  USING (user_role() = 'head');

-- Shop settings read all
CREATE POLICY shop_read ON shop_settings FOR SELECT TO authenticated, anon
  USING (true);
CREATE POLICY shop_update_head ON shop_settings FOR UPDATE TO authenticated
  USING (user_role() = 'head');
