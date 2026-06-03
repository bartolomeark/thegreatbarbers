import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { format, parseISO } from 'date-fns';
import { useAuth } from '../contexts/AuthContext';
import { Card } from '../components/Card';
import { useShopSettings } from '../hooks/useShopSettings';
import { supabase } from '../lib/supabase';
import type { Appointment, Barber } from '../types';
import {
  depositAmount,
  findNextAvailableSlot,
  formatCents,
  generateDaySlots,
  isDuplicateBooking,
  slotKey,
} from '../utils/scheduling';
import { isValidPhone, normalizePhone } from '../utils/phone';
import { Link } from 'react-router-dom';

export function Book() {
  const { profile, user } = useAuth();
  const { settings, loading: settingsLoading } = useShopSettings();
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [barberId, setBarberId] = useState('');
  const [date, setDate] = useState('');
  const [slot, setSlot] = useState('');
  const [clientName, setClientName] = useState(profile?.full_name ?? '');
  const [clientPhone, setClientPhone] = useState(profile?.phone ?? '');
  const [bookedSlots, setBookedSlots] = useState<Set<string>>(new Set());
  const [existingAppointments, setExistingAppointments] = useState<Appointment[]>([]);
  const [ratings, setRatings] = useState<Record<string, { avg: number; count: number }>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    supabase
      .from('barbers')
      .select('*')
      .eq('is_active', true)
      .then(({ data }) => setBarbers((data as Barber[]) ?? []));
  }, []);

  useEffect(() => {
    if (!barberId || !date) return;
    const dayStart = `${date}T00:00:00`;
    const dayEnd = `${date}T23:59:59`;
    supabase
      .from('appointments')
      .select('scheduled_at, client_name, client_phone, status')
      .eq('barber_id', barberId)
      .gte('scheduled_at', dayStart)
      .lte('scheduled_at', dayEnd)
      .in('status', ['pending_deposit', 'confirmed'])
      .then(({ data }) => {
        const rows = (data ?? []) as Appointment[];
        setExistingAppointments(rows);
        setBookedSlots(new Set(rows.map((r) => slotKey(parseISO(r.scheduled_at)))));
      });
  }, [barberId, date]);

  useEffect(() => {
    supabase
      .from('client_barber_ratings')
      .select('barber_id, stars')
      .then(({ data }) => {
        const map: Record<string, { sum: number; count: number }> = {};
        for (const r of data ?? []) {
          const id = (r as { barber_id: string; stars: number }).barber_id;
          if (!map[id]) map[id] = { sum: 0, count: 0 };
          map[id].sum += (r as { stars: number }).stars;
          map[id].count += 1;
        }
        const out: Record<string, { avg: number; count: number }> = {};
        for (const [id, v] of Object.entries(map)) {
          out[id] = { avg: v.sum / v.count, count: v.count };
        }
        setRatings(out);
      });
  }, []);

  const daySlots = useMemo(() => {
    if (!date) return [];
    const d = new Date(`${date}T12:00:00`);
    return generateDaySlots(d, settings).map((s) => ({
      value: format(s, "yyyy-MM-dd'T'HH:mm:ss"),
      label: format(s, 'h:mm a'),
      taken: bookedSlots.has(slotKey(s)),
    }));
  }, [date, settings, bookedSlots]);

  const deposit = depositAmount(settings);
  const holdMinutes = settings.deposit_hold_minutes ?? 30;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setMessage('');
    if (!barberId || !slot) {
      setError('Select a barber, date, and time.');
      return;
    }

    if (!isValidPhone(clientPhone)) {
      setError('Enter a valid mobile number (09XXXXXXXXX) for SMS reminders.');
      return;
    }

    const scheduledAt = new Date(slot).toISOString();
    const expiresAt = new Date(Date.now() + holdMinutes * 60_000).toISOString();

    if (
      isDuplicateBooking(clientName, clientPhone, scheduledAt, existingAppointments)
    ) {
      setError(
        'You already have an appointment at this date and time under this name and phone.',
      );
      return;
    }

    if (bookedSlots.has(slotKey(new Date(slot)))) {
      const alt = findNextAvailableSlot(new Date(slot), bookedSlots, settings);
      if (alt) {
        setError(
          `That slot is taken. Next available: ${format(alt, 'MMM d, yyyy h:mm a')}`,
        );
        setSlot(format(alt, "yyyy-MM-dd'T'HH:mm:ss"));
      } else {
        setError('That slot is taken. Please pick another date.');
      }
      return;
    }

    setSubmitting(true);
    const { data: _inserted, error: insertError } = await supabase
      .from('appointments')
      .insert({
        barber_id: barberId,
        client_profile_id: user?.id ?? null,
        client_name: clientName.trim(),
        client_phone: normalizePhone(clientPhone),
        scheduled_at: scheduledAt,
        status: 'pending_deposit',
        deposit_amount_cents: deposit,
        deposit_expires_at: expiresAt,
        payment_status: 'unpaid',
      })
      .select()
      .single();

    setSubmitting(false);

    if (insertError) {
      if (insertError.code === '23505') {
        const alt = findNextAvailableSlot(new Date(slot), bookedSlots, settings);
        setError(
          alt
            ? `Slot conflict. Try: ${format(alt, 'MMM d, yyyy h:mm a')}`
            : 'Slot already booked. Choose another time.',
        );
      } else setError(insertError.message);
      return;
    }

    setMessage(
      user
        ? `Booked! Go to My Appointments and pay ${formatCents(deposit)} securely with Stripe.`
        : `Booked! Sign in with the same phone number, then pay ${formatCents(deposit)} from My Appointments.`,
    );
    setSlot('');
  };

  if (settingsLoading) {
    return <p className="text-center py-12 text-gold">Loading shop settings…</p>;
  }

  return (
    <div className="max-w-2xl mx-auto px-4 py-10">
      <h1 className="text-2xl font-bold text-gold-light mb-6">Book your barber</h1>
      <Card>
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-sm">
            <span className="text-cream/80">Barber</span>
            <select
              value={barberId}
              onChange={(e) => setBarberId(e.target.value)}
              required
              className="mt-1 w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
            >
              <option value="">Select barber</option>
              {barbers.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.display_name}
                  {ratings[b.id]
                    ? ` ★ ${ratings[b.id].avg.toFixed(1)} (${ratings[b.id].count})`
                    : ''}
                </option>
              ))}
            </select>
          </label>

          <input
            type="date"
            value={date}
            min={format(new Date(), 'yyyy-MM-dd')}
            onChange={(e) => {
              setDate(e.target.value);
              setSlot('');
            }}
            required
            className="w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
          />

          {date && (
            <label className="block text-sm">
              <span className="text-cream/80">Time (9 AM – 6 PM)</span>
              <select
                value={slot}
                onChange={(e) => setSlot(e.target.value)}
                required
                className="mt-1 w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
              >
                <option value="">Select time</option>
                {daySlots.map((s) => (
                  <option key={s.value} value={s.value} disabled={s.taken}>
                    {s.label}
                    {s.taken ? ' (taken)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}

          <input
            className="w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
            placeholder="Your name"
            value={clientName}
            onChange={(e) => setClientName(e.target.value)}
            required
          />
          <input
            className="w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
            placeholder="Phone"
            value={clientPhone}
            onChange={(e) => setClientPhone(e.target.value)}
            required
          />

          <p className="text-sm text-cream/70">
            Deposit required: <strong className="text-gold-light">{formatCents(deposit)}</strong>{' '}
            (50%). Slot is held for {holdMinutes} minutes after booking. Reschedule allowed at least{' '}
            {settings.min_reschedule_days} days before appointment.
          </p>

          {error && <p className="text-red-400 text-sm">{error}</p>}
          {message && <p className="text-green-400 text-sm">{message}</p>}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 rounded-lg bg-gold text-ink font-semibold disabled:opacity-50"
          >
            {submitting ? 'Booking…' : 'Request appointment'}
          </button>
        </form>
      </Card>

      <p className="mt-4 text-xs text-cream/50 text-center">
        Deposits are processed by{' '}
        <a href="https://stripe.com" className="text-gold-light" target="_blank" rel="noreferrer">
          Stripe
        </a>{' '}
        (card). {!user && <> <Link to="/login" className="text-gold-light">Sign in</Link> to pay and get SMS/email reminders.</>}
      </p>
    </div>
  );
}

// Export payDeposit for client dashboard - actually I'll put it in ClientDashboard
