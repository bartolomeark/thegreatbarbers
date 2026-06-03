import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { useAuth } from '../../contexts/AuthContext';
import { Card } from '../../components/Card';
import { useShopSettings } from '../../hooks/useShopSettings';
import { supabase } from '../../lib/supabase';
import type { Appointment } from '../../types';
import { startDepositCheckout } from '../../lib/payments';
import { canReschedule, formatCents } from '../../utils/scheduling';

export function ClientDashboard() {
  const { profile, user } = useAuth();
  const { settings } = useShopSettings();
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState('');
  const [message, setMessage] = useState('');
  const [payingId, setPayingId] = useState<string | null>(null);

  const load = async () => {
    if (!user) return;
    const { data } = await supabase
      .from('appointments')
      .select('*, barbers(display_name)')
      .or(`client_profile_id.eq.${user.id},client_phone.eq.${profile?.phone ?? 'none'}`)
      .order('scheduled_at', { ascending: false });
    setAppointments((data as Appointment[]) ?? []);
  };

  useEffect(() => {
    load();
  }, [user, profile]);

  const payDeposit = async (id: string) => {
    setPayingId(id);
    setMessage('');
    const err = await startDepositCheckout(id);
    if (err) {
      setMessage(err);
      setPayingId(null);
    }
  };

  const isExpired = (apt: Appointment) => {
    if (!apt.deposit_expires_at) return false;
    return new Date(apt.deposit_expires_at).getTime() <= Date.now();
  };

  const reschedule = async (apt: Appointment) => {
    if (!canReschedule(apt.scheduled_at, settings.min_reschedule_days)) {
      setMessage(
        `Reschedule only allowed at least ${settings.min_reschedule_days} days before your appointment.`,
      );
      return;
    }
    const newDate = prompt('New date (YYYY-MM-DD):');
    const newTime = prompt('New time (HH:MM, 24h):');
    if (!newDate || !newTime) return;
    const scheduled_at = new Date(`${newDate}T${newTime}:00`).toISOString();

    const { error } = await supabase
      .from('appointments')
      .update({ status: 'cancelled', cancelled_at: new Date().toISOString() })
      .eq('id', apt.id);

    if (error) {
      setMessage(error.message);
      return;
    }

    const { error: bookError } = await supabase.from('appointments').insert({
      barber_id: apt.barber_id,
      client_profile_id: apt.client_profile_id,
      client_name: apt.client_name,
      client_phone: apt.client_phone,
      scheduled_at,
      status: 'confirmed',
      deposit_amount_cents: apt.deposit_amount_cents,
      deposit_paid_at: apt.deposit_paid_at,
      reschedule_of: apt.id,
    });

    if (bookError) setMessage(bookError.message);
    else {
      setMessage('Rescheduled successfully.');
      load();
    }
  };

  const rateBarber = async (apt: Appointment) => {
    const { error } = await supabase.from('client_barber_ratings').insert({
      appointment_id: apt.id,
      barber_id: apt.barber_id,
      client_profile_id: user?.id,
      client_name: apt.client_name,
      stars,
      comment: comment || null,
    });
    if (error) setMessage(error.message);
    else {
      setMessage('Thanks for your rating!');
      setComment('');
      load();
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <h1 className="text-2xl font-bold text-gold-light mb-6">My appointments</h1>
      {message && <p className="mb-4 text-green-400 text-sm">{message}</p>}

      {appointments.length === 0 ? (
        <Card>
          <p className="text-cream/70">No appointments yet. <a href="/book" className="text-gold-light">Book one</a>.</p>
        </Card>
      ) : (
        <div className="space-y-4">
          {appointments.map((apt) => (
            <Card key={apt.id}>
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <p className="font-semibold text-gold-light">
                    {(apt.barbers as { display_name: string })?.display_name ?? 'Barber'}
                  </p>
                  <p className="text-sm">{format(parseISO(apt.scheduled_at), 'PPP p')}</p>
                  <p className="text-xs text-cream/60 capitalize">Status: {apt.status.replace('_', ' ')}</p>
                  <p className="text-xs">Deposit: {formatCents(apt.deposit_amount_cents)}</p>
                </div>
                <div className="flex flex-col gap-2">
                  {apt.status === 'pending_deposit' && (
                    <button
                      type="button"
                      onClick={() => payDeposit(apt.id)}
                      disabled={payingId === apt.id || isExpired(apt)}
                      className="text-sm px-3 py-1.5 rounded bg-gold text-ink disabled:opacity-50"
                    >
                      {isExpired(apt)
                        ? 'Deposit hold expired'
                        : payingId === apt.id
                          ? 'Redirecting to Stripe…'
                          : 'Pay deposit (secure)'}
                    </button>
                  )}
                  {apt.status === 'confirmed' &&
                    canReschedule(apt.scheduled_at, settings.min_reschedule_days) && (
                      <button
                        type="button"
                        onClick={() => reschedule(apt)}
                        className="text-sm px-3 py-1.5 rounded border border-gold/40"
                      >
                        Reschedule
                      </button>
                    )}
                  {apt.status === 'completed' && (
                    <div className="space-y-2">
                      <select
                        value={stars}
                        onChange={(e) => setStars(Number(e.target.value))}
                        className="text-sm bg-ink border border-gold/30 rounded px-2 py-1"
                      >
                        {[5, 4, 3, 2, 1].map((n) => (
                          <option key={n} value={n}>
                            {n} stars
                          </option>
                        ))}
                      </select>
                      <input
                        placeholder="Comment (optional)"
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        className="text-sm w-full px-2 py-1 rounded bg-ink border border-gold/30"
                      />
                      <button
                        type="button"
                        onClick={() => rateBarber(apt)}
                        className="text-sm px-3 py-1.5 rounded border border-gold/40 w-full"
                      >
                        Rate barber
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
