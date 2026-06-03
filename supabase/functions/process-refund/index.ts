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
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);

    const supabaseUser = userClient(authHeader);
    const {
      data: { user },
    } = await supabaseUser.auth.getUser();
    if (!user) return json({ error: 'Unauthorized' }, 401);

    const { data: profile } = await supabaseUser
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single();

    if (profile?.role !== 'head') return json({ error: 'Head only' }, 403);

    const { emergencyId } = await req.json();
    const admin = adminClient();

    const { data: em } = await admin
      .from('emergency_cancellations')
      .select('*, appointments(*)')
      .eq('id', emergencyId)
      .single();

    if (!em || em.status !== 'approved') {
      return json({ error: 'Emergency must be approved first' }, 400);
    }

    const apt = em.appointments;
    if (!apt?.stripe_payment_intent_id) {
      return json({ error: 'No payment to refund' }, 400);
    }

    const refund = await stripe.refunds.create({
      payment_intent: apt.stripe_payment_intent_id,
      amount: em.refund_amount_cents ?? apt.deposit_amount_cents,
    });

    await admin
      .from('appointments')
      .update({
        payment_status: 'refunded',
        stripe_refund_id: refund.id,
      })
      .eq('id', apt.id);

    await admin
      .from('emergency_cancellations')
      .update({ refund_processed: true })
      .eq('id', emergencyId);

    return json({ refundId: refund.id });
  } catch (e) {
    return json({ error: (e as Error).message }, 500);
  }
});

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
