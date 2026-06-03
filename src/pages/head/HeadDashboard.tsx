import { useEffect, useMemo, useState } from 'react';
import { format, startOfMonth, subMonths } from 'date-fns';
import { useAuth } from '../../contexts/AuthContext';
import { Card } from '../../components/Card';
import { supabase } from '../../lib/supabase';
import type {
  Appointment,
  Barber,
  DailyBarberCount,
  EmergencyCancellation,
  WalkInToken,
} from '../../types';
import { processEmergencyRefund } from '../../lib/payments';
import { formatCents } from '../../utils/scheduling';

interface BarberStats {
  barber_id: string;
  display_name: string;
  online: number;
  walk_in: number;
  total: number;
}

export function HeadDashboard() {
  const { user } = useAuth();
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [dailyCounts, setDailyCounts] = useState<DailyBarberCount[]>([]);
  const [walkIns, setWalkIns] = useState<WalkInToken[]>([]);
  const [emergencies, setEmergencies] = useState<EmergencyCancellation[]>([]);
  const [monthlyApts, setMonthlyApts] = useState<Appointment[]>([]);
  const [broadcastMsg, setBroadcastMsg] = useState('');
  const [broadcastDate, setBroadcastDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [verifyBarber, setVerifyBarber] = useState('');
  const [verifyWalkIn, setVerifyWalkIn] = useState(0);
  const [verifyOnline, setVerifyOnline] = useState(0);
  const [verifyDate, setVerifyDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [message, setMessage] = useState('');

  const monthStart = format(startOfMonth(subMonths(new Date(), 0)), 'yyyy-MM-dd');

  const load = async () => {
    const { data: b } = await supabase.from('barbers').select('*, profiles(full_name)');
    setBarbers((b as Barber[]) ?? []);

    const { data: dc } = await supabase
      .from('daily_barber_counts')
      .select('*, barbers(display_name)')
      .gte('count_date', monthStart)
      .order('count_date', { ascending: false });
    setDailyCounts((dc as DailyBarberCount[]) ?? []);

    const { data: wi } = await supabase
      .from('walk_in_tokens')
      .select('*, barbers(display_name)')
      .gte('token_date', monthStart);
    setWalkIns((wi as WalkInToken[]) ?? []);

    const { data: em } = await supabase
      .from('emergency_cancellations')
      .select('*, appointments(*), barbers(display_name)')
      .eq('status', 'pending');
    setEmergencies((em as EmergencyCancellation[]) ?? []);

    const { data: apts } = await supabase
      .from('appointments')
      .select('*')
      .gte('created_at', `${monthStart}T00:00:00`)
      .in('status', ['confirmed', 'completed', 'pending_deposit']);
    setMonthlyApts((apts as Appointment[]) ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  const leaderboard: BarberStats[] = useMemo(() => {
    const map = new Map<string, BarberStats>();
    for (const b of barbers) {
      map.set(b.id, {
        barber_id: b.id,
        display_name: b.display_name,
        online: 0,
        walk_in: 0,
        total: 0,
      });
    }
    for (const d of dailyCounts) {
      const row = map.get(d.barber_id);
      if (row) {
        row.online += d.online_completed;
        row.walk_in += d.walk_in_tokens_verified ?? d.walk_in_tokens_reported;
        row.total = row.online + row.walk_in;
      }
    }
    return [...map.values()].sort((a, b) => b.total - a.total);
  }, [barbers, dailyCounts]);

  const summary = useMemo(() => {
    const online = monthlyApts.filter((a) => a.status === 'completed').length;
    const walkInTotal = walkIns.reduce((s, w) => s + w.token_count, 0);
    return {
      onlineBookings: monthlyApts.length,
      completedOnline: online,
      walkInTokens: walkInTotal,
      pendingEmergencies: emergencies.length,
    };
  }, [monthlyApts, walkIns, emergencies]);

  const decideEmergency = async (id: string, approved: boolean) => {
    const em = emergencies.find((e) => e.id === id);
    if (!em) return;

    const { error } = await supabase
      .from('emergency_cancellations')
      .update({
        status: approved ? 'approved' : 'declined',
        decided_by: user?.id,
        decided_at: new Date().toISOString(),
      })
      .eq('id', id);

    if (error) {
      setMessage(error.message);
      return;
    }

    if (approved) {
      await supabase
        .from('appointments')
        .update({
          status: 'cancelled',
          cancelled_at: new Date().toISOString(),
          cancel_reason: `Emergency: ${em.reason}`,
        })
        .eq('id', em.appointment_id);

      const refundErr = await processEmergencyRefund(id);
      if (refundErr) {
        setMessage(
          `Approved and cancelled. Stripe refund note: ${refundErr} (refund manually if no card payment).`,
        );
      } else {
        setMessage('Approved — deposit refunded via Stripe where applicable.');
      }
    } else {
      setMessage('Emergency declined.');
    }
    load();
  };

  const verifyCounts = async () => {
    if (!verifyBarber) return;
    const { data: existing } = await supabase
      .from('daily_barber_counts')
      .select('*')
      .eq('barber_id', verifyBarber)
      .eq('count_date', verifyDate)
      .maybeSingle();

    const payload = {
      barber_id: verifyBarber,
      count_date: verifyDate,
      online_completed: verifyOnline,
      walk_in_tokens_reported: verifyWalkIn,
      walk_in_tokens_verified: verifyWalkIn,
      verified_by: user?.id,
      verified_at: new Date().toISOString(),
    };

    const { error } = existing
      ? await supabase.from('daily_barber_counts').update(payload).eq('id', existing.id)
      : await supabase.from('daily_barber_counts').insert(payload);

    if (error) setMessage(error.message);
    else {
      setMessage('Counts verified and saved.');
      load();
    }
  };

  const sendBroadcast = async () => {
    if (!broadcastMsg.trim() || !user) return;

    const { data: broadcast, error } = await supabase
      .from('head_broadcasts')
      .insert({
        message: broadcastMsg,
        target_date: broadcastDate,
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      setMessage(error.message);
      return;
    }

    const { data: targets } = await supabase
      .from('appointments')
      .select('id, client_name, client_phone')
      .gte('scheduled_at', `${broadcastDate}T00:00:00`)
      .lte('scheduled_at', `${broadcastDate}T23:59:59`)
      .in('status', ['confirmed', 'pending_deposit']);

    if (targets?.length) {
      await supabase.from('broadcast_deliveries').insert(
        targets.map((t) => ({
          broadcast_id: broadcast.id,
          appointment_id: t.id,
          client_name: t.client_name,
          client_phone: t.client_phone,
          delivery_status: 'queued',
        })),
      );
    }

    setMessage(
      `Broadcast queued for ${targets?.length ?? 0} clients on ${broadcastDate}. (Connect SMS provider in production.)`,
    );
    setBroadcastMsg('');
    load();
  };

  return (
    <div className="max-w-5xl mx-auto px-4 py-10 space-y-8">
      <h1 className="text-2xl font-bold text-gold-light">Head — Admin dashboard</h1>
      {message && <p className="text-green-400 text-sm">{message}</p>}

      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Month bookings" value={summary.onlineBookings} />
        <Stat label="Completed online" value={summary.completedOnline} />
        <Stat label="Walk-in tokens (month)" value={summary.walkInTokens} />
        <Stat label="Pending emergencies" value={summary.pendingEmergencies} />
      </div>

      <Card title="Top barbers (compensation view)">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-cream/60 border-b border-gold/20">
              <th className="py-2">Barber</th>
              <th>Online done</th>
              <th>Walk-ins</th>
              <th>Total</th>
            </tr>
          </thead>
          <tbody>
            {leaderboard.map((row, i) => (
              <tr key={row.barber_id} className="border-b border-gold/10">
                <td className="py-2">
                  {i === 0 && <span className="text-gold mr-1">★</span>}
                  {row.display_name}
                </td>
                <td>{row.online}</td>
                <td>{row.walk_in}</td>
                <td className="font-semibold text-gold-light">{row.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      <Card title="Manual count verification (counter)">
        <p className="text-sm text-cream/60 mb-3">
          After 6 PM: enter walk-in tokens + online sessions completed for each barber.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          <select
            value={verifyBarber}
            onChange={(e) => setVerifyBarber(e.target.value)}
            className="px-3 py-2 rounded bg-ink border border-gold/30"
          >
            <option value="">Select barber</option>
            {barbers.map((b) => (
              <option key={b.id} value={b.id}>
                {b.display_name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={verifyDate}
            onChange={(e) => setVerifyDate(e.target.value)}
            className="px-3 py-2 rounded bg-ink border border-gold/30"
          />
          <input
            type="number"
            min={0}
            placeholder="Walk-in tokens"
            value={verifyWalkIn}
            onChange={(e) => setVerifyWalkIn(Number(e.target.value))}
            className="px-3 py-2 rounded bg-ink border border-gold/30"
          />
          <input
            type="number"
            min={0}
            placeholder="Online completed"
            value={verifyOnline}
            onChange={(e) => setVerifyOnline(Number(e.target.value))}
            className="px-3 py-2 rounded bg-ink border border-gold/30"
          />
        </div>
        <button
          type="button"
          onClick={verifyCounts}
          className="mt-3 px-4 py-2 rounded bg-gold text-ink text-sm font-medium"
        >
          Verify & save counts
        </button>
      </Card>

      <Card title="Emergency requests">
        {emergencies.length === 0 ? (
          <p className="text-sm text-cream/60">No pending requests.</p>
        ) : (
          <ul className="space-y-4">
            {emergencies.map((e) => (
              <li key={e.id} className="border border-gold/20 rounded-lg p-3">
                <p className="font-medium">
                  {(e.barbers as { display_name: string })?.display_name}
                </p>
                <p className="text-sm text-cream/70">{e.reason}</p>
                <p className="text-xs">
                  Refund: {formatCents(e.refund_amount_cents ?? 0)}
                </p>
                <div className="flex gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => decideEmergency(e.id, true)}
                    className="px-3 py-1 text-sm rounded bg-green-700/40"
                  >
                    Approve + refund
                  </button>
                  <button
                    type="button"
                    onClick={() => decideEmergency(e.id, false)}
                    className="px-3 py-1 text-sm rounded border border-red-400/40"
                  >
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card title="Broadcast to scheduled clients">
        <textarea
          value={broadcastMsg}
          onChange={(e) => setBroadcastMsg(e.target.value)}
          placeholder="Message for clients with appointments on this date…"
          className="w-full mb-2 px-3 py-2 rounded bg-ink border border-gold/30 min-h-[100px]"
        />
        <input
          type="date"
          value={broadcastDate}
          onChange={(e) => setBroadcastDate(e.target.value)}
          className="mb-2 px-3 py-2 rounded bg-ink border border-gold/30"
        />
        <button
          type="button"
          onClick={sendBroadcast}
          className="px-4 py-2 rounded bg-gold text-ink text-sm font-medium"
        >
          Queue broadcast
        </button>
      </Card>

      <Card title="Recent daily verifications">
        <ul className="text-sm space-y-2 max-h-48 overflow-y-auto">
          {dailyCounts.slice(0, 15).map((d) => (
            <li key={d.id} className="flex justify-between text-cream/80">
              <span>
                {(d.barbers as { display_name: string })?.display_name} — {d.count_date}
              </span>
              <span>
                online {d.online_completed} / walk-in{' '}
                {d.walk_in_tokens_verified ?? d.walk_in_tokens_reported}
                {d.verified_at && ' ✓'}
              </span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-gold/25 bg-ink-soft p-4 text-center">
      <p className="text-2xl font-bold text-gold-light">{value}</p>
      <p className="text-xs text-cream/60 mt-1">{label}</p>
    </div>
  );
}
