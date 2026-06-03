import { useEffect, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { useAuth } from '../../contexts/AuthContext';
import { Card } from '../../components/Card';
import { supabase } from '../../lib/supabase';
import type { Appointment, Barber, EmergencyCancellation, WalkInToken } from '../../types';

export function BarberDashboard() {
  const { user } = useAuth();
  const [barber, setBarber] = useState<Barber | null>(null);
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [walkIn, setWalkIn] = useState<WalkInToken | null>(null);
  const [tokenInput, setTokenInput] = useState(0);
  const [emergencies, setEmergencies] = useState<EmergencyCancellation[]>([]);
  const [clientStars, setClientStars] = useState(4);
  const [clientComment, setClientComment] = useState('');
  const [emergencyReason, setEmergencyReason] = useState('');
  const [selectedApt, setSelectedApt] = useState('');
  const [message, setMessage] = useState('');

  const today = format(new Date(), 'yyyy-MM-dd');

  const load = async () => {
    if (!user) return;
    const { data: b } = await supabase
      .from('barbers')
      .select('*')
      .eq('profile_id', user.id)
      .single();
    if (!b) return;
    setBarber(b as Barber);

    const { data: apts } = await supabase
      .from('appointments')
      .select('*')
      .eq('barber_id', (b as Barber).id)
      .gte('scheduled_at', `${today}T00:00:00`)
      .lte('scheduled_at', `${today}T23:59:59`)
      .in('status', ['confirmed', 'pending_deposit', 'completed'])
      .order('scheduled_at');
    setAppointments((apts as Appointment[]) ?? []);

    const { data: wi } = await supabase
      .from('walk_in_tokens')
      .select('*')
      .eq('barber_id', (b as Barber).id)
      .eq('token_date', today)
      .maybeSingle();
    setWalkIn((wi as WalkInToken) ?? null);
    setTokenInput((wi as WalkInToken)?.token_count ?? 0);

    const { data: em } = await supabase
      .from('emergency_cancellations')
      .select('*, appointments(*)')
      .eq('barber_id', (b as Barber).id)
      .order('created_at', { ascending: false })
      .limit(10);
    setEmergencies((em as EmergencyCancellation[]) ?? []);
  };

  useEffect(() => {
    load();
  }, [user]);

  const completeSession = async (apt: Appointment) => {
    const { error } = await supabase
      .from('appointments')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', apt.id);
    if (error) setMessage(error.message);
    else {
      const { data: existing } = await supabase
        .from('daily_barber_counts')
        .select('*')
        .eq('barber_id', barber!.id)
        .eq('count_date', today)
        .maybeSingle();

      if (existing) {
        await supabase
          .from('daily_barber_counts')
          .update({ online_completed: (existing.online_completed ?? 0) + 1 })
          .eq('id', existing.id);
      } else {
        await supabase.from('daily_barber_counts').insert({
          barber_id: barber!.id,
          count_date: today,
          online_completed: 1,
          walk_in_tokens_reported: walkIn?.token_count ?? 0,
        });
      }
      setMessage('Session marked done (+1 online session).');
      load();
    }
  };

  const saveWalkInTokens = async () => {
    if (!barber) return;
    const payload = {
      barber_id: barber.id,
      token_date: today,
      token_count: tokenInput,
      updated_at: new Date().toISOString(),
    };
    const { error } = walkIn
      ? await supabase.from('walk_in_tokens').update(payload).eq('id', walkIn.id)
      : await supabase.from('walk_in_tokens').insert(payload);
    if (error) setMessage(error.message);
    else {
      setMessage('Walk-in tokens saved. Bring tokens to counter after 6 PM for Head verification.');
      load();
    }
  };

  const requestEmergency = async () => {
    if (!barber || !selectedApt || !emergencyReason.trim()) return;
    const apt = appointments.find((a) => a.id === selectedApt);
    const { error } = await supabase.from('emergency_cancellations').insert({
      barber_id: barber.id,
      appointment_id: selectedApt,
      reason: emergencyReason,
      refund_amount_cents: apt?.deposit_amount_cents ?? 0,
    });
    if (error) setMessage(error.message);
    else {
      setMessage('Emergency request sent to Head for approval.');
      setEmergencyReason('');
      load();
    }
  };

  const rateClient = async (apt: Appointment) => {
    const { error } = await supabase.from('barber_client_ratings').insert({
      appointment_id: apt.id,
      barber_id: barber!.id,
      client_name: apt.client_name,
      client_phone: apt.client_phone,
      stars: clientStars,
      comment: clientComment || null,
    });
    if (error) setMessage(error.message);
    else {
      setMessage('Client rating submitted.');
      setClientComment('');
      load();
    }
  };

  if (!barber) {
    return (
      <p className="text-center py-12 text-cream/70">
        No barber profile linked. Register as barber or ask Head to link your account.
      </p>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-10 space-y-8">
      <h1 className="text-2xl font-bold text-gold-light">
        Barber — {barber.display_name}
      </h1>
      {message && <p className="text-green-400 text-sm">{message}</p>}

      <Card title={`Today's schedule (${today})`}>
        {appointments.length === 0 ? (
          <p className="text-cream/60 text-sm">No clients scheduled today.</p>
        ) : (
          <ul className="space-y-3">
            {appointments.map((apt) => (
              <li
                key={apt.id}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-gold/10 pb-3"
              >
                <div>
                  <p className="font-medium">{apt.client_name}</p>
                  <p className="text-sm text-cream/70">{apt.client_phone}</p>
                  <p className="text-sm">{format(parseISO(apt.scheduled_at), 'h:mm a')}</p>
                  <p className="text-xs capitalize">{apt.status}</p>
                </div>
                <div className="flex gap-2 flex-wrap">
                  {apt.status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => completeSession(apt)}
                      className="px-3 py-1.5 text-sm rounded bg-gold text-ink"
                    >
                      Done session
                    </button>
                  )}
                  {apt.status === 'completed' && (
                    <button
                      type="button"
                      onClick={() => rateClient(apt)}
                      className="px-3 py-1.5 text-sm rounded border border-gold/40"
                    >
                      Rate client ({clientStars}★)
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Walk-in tokens (9 AM – 6 PM)">
        <p className="text-sm text-cream/60 mb-3">
          Add one token per walk-in client. After work, Head verifies walk-ins + online
          completions at the counter.
        </p>
        <div className="flex items-center gap-3">
          <input
            type="number"
            min={0}
            value={tokenInput}
            onChange={(e) => setTokenInput(Number(e.target.value))}
            className="w-24 px-3 py-2 rounded bg-ink border border-gold/30"
          />
          <button
            type="button"
            onClick={saveWalkInTokens}
            className="px-4 py-2 rounded bg-gold text-ink text-sm font-medium"
          >
            Save tokens
          </button>
        </div>
      </Card>

      <Card title="Emergency cancellation">
        <p className="text-sm text-cream/60 mb-3">
          If approved, client deposit is refunded (walk-in substitute or reschedule).
        </p>
        <select
          value={selectedApt}
          onChange={(e) => setSelectedApt(e.target.value)}
          className="w-full mb-2 px-3 py-2 rounded bg-ink border border-gold/30"
        >
          <option value="">Select appointment</option>
          {appointments
            .filter((a) => a.status === 'confirmed')
            .map((a) => (
              <option key={a.id} value={a.id}>
                {a.client_name} — {format(parseISO(a.scheduled_at), 'h:mm a')}
              </option>
            ))}
        </select>
        <textarea
          value={emergencyReason}
          onChange={(e) => setEmergencyReason(e.target.value)}
          placeholder="Reason for emergency"
          className="w-full mb-2 px-3 py-2 rounded bg-ink border border-gold/30 min-h-[80px]"
        />
        <button
          type="button"
          onClick={requestEmergency}
          className="px-4 py-2 rounded border border-red-400/50 text-red-300 text-sm"
        >
          Request emergency cancel
        </button>
        {emergencies.length > 0 && (
          <ul className="mt-4 text-xs space-y-1 text-cream/60">
            {emergencies.map((e) => (
              <li key={e.id}>
                {e.status} — {e.reason.slice(0, 40)}…
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="flex gap-2 items-center text-sm">
        <span>Rate client stars:</span>
        <select
          value={clientStars}
          onChange={(e) => setClientStars(Number(e.target.value))}
          className="bg-ink border border-gold/30 rounded px-2 py-1"
        >
          {[5, 4, 3, 2, 1].map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <input
          placeholder="Client comment"
          value={clientComment}
          onChange={(e) => setClientComment(e.target.value)}
          className="flex-1 px-2 py-1 rounded bg-ink border border-gold/30"
        />
      </div>
    </div>
  );
}
