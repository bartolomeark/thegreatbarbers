import Stripe from 'https://esm.sh/stripe@17.7.0?target=deno';
import { adminClient } from '../_shared/supabase.ts';

const stripe = new Stripe(Deno.env.get('STRIPE_SECRET_KEY')!, {
  apiVersion: '2024-12-18.acacia',
  httpClient: Stripe.createFetchHttpClient(),
});

const cryptoProvider = Stripe.createSubtleCryptoProvider();

Deno.serve(async (req) => {
  const signature = req.headers.get('Stripe-Signature');
  const body = await req.text();
  if (!signature) return new Response('Missing signature', { status: 400 });

  let event: Stripe.Event;
  try {
    event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      Deno.env.get('STRIPE_WEBHOOK_SECRET')!,
      undefined,
      cryptoProvider,
    );
  } catch (err) {
    console.error('Webhook signature failed', err);
    return new Response('Invalid signature', { status: 400 });
  }

  const admin = adminClient();

  if (event.type === 'checkout.session.completed') {
    const session = event.data.object as Stripe.Checkout.Session;
    const appointmentId = session.metadata?.appointment_id;
    if (appointmentId) {
      const { data: apt } = await admin
        .from('appointments')
        .select('status, deposit_expires_at')
        .eq('id', appointmentId)
        .single();

      // Only confirm if still in the hold window.
      const expired =
        apt?.deposit_expires_at && new Date(apt.deposit_expires_at) <= new Date();
      if (apt?.status !== 'pending_deposit' || expired) {
        // Payment arrived late or appointment already changed. Record payment id for manual review.
        await admin
          .from('appointments')
          .update({
            payment_status: 'paid',
            stripe_payment_intent_id:
              typeof session.payment_intent === 'string'
                ? session.payment_intent
                : session.payment_intent?.id ?? null,
          })
          .eq('id', appointmentId);
        return new Response(JSON.stringify({ received: true }), {
          headers: { 'Content-Type': 'application/json' },
        });
      }

      await admin
        .from('appointments')
        .update({
          status: 'confirmed',
          payment_status: 'paid',
          deposit_paid_at: new Date().toISOString(),
          stripe_payment_intent_id:
            typeof session.payment_intent === 'string'
              ? session.payment_intent
              : session.payment_intent?.id ?? null,
        })
        .eq('id', appointmentId);
    }
  }

  if (event.type === 'checkout.session.expired') {
    const session = event.data.object as Stripe.Checkout.Session;
    const appointmentId = session.metadata?.appointment_id;
    if (appointmentId) {
      await admin
        .from('appointments')
        .update({ payment_status: 'unpaid' })
        .eq('id', appointmentId)
        .eq('payment_status', 'processing');
    }
  }

  return new Response(JSON.stringify({ received: true }), {
    headers: { 'Content-Type': 'application/json' },
  });
});
