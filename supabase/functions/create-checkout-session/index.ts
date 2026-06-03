import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';
import { corsHeaders } from '../_shared/cors.ts';
import { adminClient, userClient } from '../_shared/supabase.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  apiVersion: '2024-12-18.acacia',
  httpClient: Stripe.createFetchHttpClient(),
});

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return json({ error: 'Unauthorized' }, 401);
    }

    const { appointmentId } = await req.json();
    if (!appointmentId) return json({ error: 'appointmentId required' }, 400);

    const supabaseUser = userClient(authHeader);
    const {
      data: { user },
    } = await supabaseUser.auth.getUser();
    if (!user) return json({ error: 'Unauthorized' }, 401);

    const admin = adminClient();
    const { data: apt, error: aptError } = await admin
      .from('appointments')
      .select('*, barbers(display_name)')
      .eq('id', appointmentId)
      .single();

    if (aptError || !apt) return json({ error: 'Appointment not found' }, 404);
    if (apt.status !== 'pending_deposit') {
      return json({ error: 'Appointment is not awaiting deposit' }, 400);
    }
    if (apt.deposit_expires_at && new Date(apt.deposit_expires_at) <= new Date()) {
      await admin
        .from('appointments')
        .update({
          status: 'cancelled',
          cancelled_at: new Date().toISOString(),
          cancel_reason: 'Deposit not paid in time',
          payment_status: 'unpaid',
        })
        .eq('id', appointmentId)
        .eq('status', 'pending_deposit');
      return json({ error: 'Deposit hold expired. Please book again.' }, 400);
    }

    const { data: profile } = await admin
      .from('profiles')
      .select('phone, email, full_name')
      .eq('id', user.id)
      .single();

    const ownsBooking =
      apt.client_profile_id === user.id ||
      (profile?.phone && apt.client_phone === profile.phone);

    if (!ownsBooking) return json({ error: 'Not allowed to pay for this booking' }, 403);

    const appUrl = Deno.env.get('APP_URL') ?? 'http://localhost:5173';
    const barberName = apt.barbers?.display_name ?? 'your barber';

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: profile?.email ?? user.email ?? undefined,
      expires_at: apt.deposit_expires_at
        ? Math.floor(new Date(apt.deposit_expires_at).getTime() / 1000)
        : undefined,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: 'php',
            unit_amount: apt.deposit_amount_cents,
            product_data: {
              name: `Deposit — The Great Barbers`,
              description: `50% deposit with ${barberName}`,
            },
          },
        },
      ],
      metadata: {
        appointment_id: appointmentId,
        client_user_id: user.id,
      },
      success_url: `${appUrl}/payment/success?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl}/payment/cancel?appointment_id=${appointmentId}`,
    });

    await admin
      .from('appointments')
      .update({
        stripe_checkout_session_id: session.id,
        payment_status: 'processing',
      })
      .eq('id', appointmentId);

    return json({ url: session.url });
  } catch (e) {
    console.error(e);
    return json({ error: (e as Error).message }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
