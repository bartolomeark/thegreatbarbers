export type UserRole = 'client' | 'barber' | 'head';

export type AppointmentStatus =
  | 'pending_deposit'
  | 'confirmed'
  | 'completed'
  | 'cancelled'
  | 'rescheduled'
  | 'no_show';

export type EmergencyStatus = 'pending' | 'approved' | 'declined';

export interface Profile {
  id: string;
  role: UserRole;
  full_name: string;
  phone: string | null;
  email: string | null;
  notify_email: boolean;
  notify_sms: boolean;
  contact_verified_at: string | null;
  created_at: string;
}

export interface Barber {
  id: string;
  profile_id: string;
  display_name: string;
  is_active: boolean;
  bio: string | null;
  created_at: string;
  profiles?: Profile;
}

export interface ShopSettings {
  id: number;
  service_price_cents: number;
  deposit_percent: number;
  deposit_hold_minutes?: number;
  min_reschedule_days: number;
  slot_minutes: number;
  work_start_hour: number;
  work_end_hour: number;
}

export interface Appointment {
  id: string;
  barber_id: string;
  client_profile_id: string | null;
  client_name: string;
  client_phone: string;
  scheduled_at: string;
  status: AppointmentStatus;
  deposit_amount_cents: number;
  deposit_paid_at: string | null;
  payment_status?: 'unpaid' | 'processing' | 'paid' | 'refunded' | 'failed';
  stripe_checkout_session_id?: string | null;
  deposit_expires_at?: string | null;
  completed_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  reschedule_of: string | null;
  created_at: string;
  updated_at: string;
  barbers?: Barber;
}

export interface WalkInToken {
  id: string;
  barber_id: string;
  token_date: string;
  token_count: number;
}

export interface DailyBarberCount {
  id: string;
  barber_id: string;
  count_date: string;
  online_completed: number;
  walk_in_tokens_reported: number;
  walk_in_tokens_verified: number | null;
  head_notes: string | null;
  verified_at: string | null;
  barbers?: Barber;
}

export interface EmergencyCancellation {
  id: string;
  barber_id: string;
  appointment_id: string;
  reason: string;
  status: EmergencyStatus;
  head_decision_notes: string | null;
  refund_amount_cents: number | null;
  refund_processed: boolean;
  created_at: string;
  appointments?: Appointment;
  barbers?: Barber;
}

export interface HeadBroadcast {
  id: string;
  message: string;
  target_date: string;
  sent_at: string;
}

export interface BarberRatingSummary {
  barber_id: string;
  display_name: string;
  avg_stars: number;
  rating_count: number;
}
