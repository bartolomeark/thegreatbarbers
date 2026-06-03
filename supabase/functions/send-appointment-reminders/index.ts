import { adminClient } from '../_shared/supabase.ts';

/** Cron: run hourly. Sends 24h and 2h reminders via Resend (email) and Twilio (SMS). */
Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  const auth = req.headers.get('Authorization');
  if (cronSecret && auth !== `Bearer ${cronSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  const admin = adminClient();
  const now = new Date();
  const windows = [
    { type: '24h', hours: 24 },
    { type: '2h', hours: 2 },
  ] as const;

  let sent = 0;

  for (const { type, hours } of windows) {
    const from = new Date(now.getTime() + (hours - 0.5) * 3600000);
    const to = new Date(now.getTime() + (hours + 0.5) * 3600000);

    const { data: appointments } = await admin
      .from('appointments')
      .select(
        `
        id, scheduled_at, client_name, client_phone, client_profile_id,
        barbers ( display_name, profile_id, profiles ( email, phone, full_name, notify_email, notify_sms ) )
      `,
      )
      .eq('status', 'confirmed')
      .gte('scheduled_at', from.toISOString())
      .lte('scheduled_at', to.toISOString());

    for (const apt of appointments ?? []) {
      const when = new Date(apt.scheduled_at).toLocaleString('en-PH', {
        timeZone: 'Asia/Manila',
      });
      const barberName = apt.barbers?.display_name ?? 'your barber';
      const barberProfile = apt.barbers?.profiles;

      let clientEmail: string | null = null;
      let clientPhone = apt.client_phone;
      let clientNotifyEmail = true;
      let clientNotifySms = true;

      if (apt.client_profile_id) {
        const { data: cp } = await admin
          .from('profiles')
          .select('email, phone, notify_email, notify_sms')
          .eq('id', apt.client_profile_id)
          .single();
        if (cp) {
          clientEmail = cp.email;
          clientPhone = cp.phone ?? clientPhone;
          clientNotifyEmail = cp.notify_email;
          clientNotifySms = cp.notify_sms;
        }
      }

      const clientMsg = `Reminder (${type}): Your haircut with ${barberName} is on ${when}. — The Great Barbers`;
      const barberMsg = `Reminder (${type}): Client ${apt.client_name} at ${when}. — The Great Barbers`;

      if (clientEmail && clientNotifyEmail) {
        const ok = await sendEmail(
          clientEmail,
          `Appointment in ${type}`,
          clientMsg,
        );
        if (ok) {
          await recordReminder(admin, apt.id, 'client', type, 'email');
          sent++;
        }
      }

      if (clientPhone && clientNotifySms) {
        const ok = await sendSms(clientPhone, clientMsg);
        if (ok) {
          await recordReminder(admin, apt.id, 'client', type, 'sms');
          sent++;
        }
      }

      if (barberProfile?.email && barberProfile.notify_email) {
        const ok = await sendEmail(
          barberProfile.email,
          `Upcoming client (${type})`,
          barberMsg,
        );
        if (ok) {
          await recordReminder(admin, apt.id, 'barber', type, 'email');
          sent++;
        }
      }

      if (barberProfile?.phone && barberProfile.notify_sms) {
        const ok = await sendSms(barberProfile.phone, barberMsg);
        if (ok) {
          await recordReminder(admin, apt.id, 'barber', type, 'sms');
          sent++;
        }
      }
    }
  }

  return new Response(JSON.stringify({ sent }), {
    headers: { 'Content-Type': 'application/json' },
  });
});

async function recordReminder(
  admin: ReturnType<typeof adminClient>,
  appointmentId: string,
  role: string,
  type: string,
  channel: string,
) {
  await admin.from('appointment_reminders').upsert(
    {
      appointment_id: appointmentId,
      recipient_role: role,
      reminder_type: type,
      channel,
    },
    { onConflict: 'appointment_id,recipient_role,reminder_type,channel' },
  );
}

async function sendEmail(to: string, subject: string, text: string): Promise<boolean> {
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('RESEND_FROM_EMAIL') ?? 'bookings@thegreatbarbers.com';
  if (!key) return false;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${key}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from, to, subject, text }),
  });
  return res.ok;
}

async function sendSms(to: string, body: string): Promise<boolean> {
  const sid = Deno.env.get('TWILIO_ACCOUNT_SID');
  const token = Deno.env.get('TWILIO_AUTH_TOKEN');
  const from = Deno.env.get('TWILIO_PHONE_NUMBER');
  if (!sid || !token || !from) return false;

  const normalized = to.startsWith('+') ? to : `+63${to.replace(/^0/, '')}`;
  const url = `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: normalized, From: from, Body: body }),
  });
  return res.ok;
}
