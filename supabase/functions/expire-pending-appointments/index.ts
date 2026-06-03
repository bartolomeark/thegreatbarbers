import { adminClient } from '../_shared/supabase.ts';

/** Cron: run every 5 minutes. Cancels appointments whose deposit hold expired. */
Deno.serve(async (req) => {
  const cronSecret = Deno.env.get('CRON_SECRET');
  const auth = req.headers.get('Authorization');
  if (cronSecret && auth !== `Bearer ${cronSecret}`) {
    return new Response('Unauthorized', { status: 401 });
  }

  const admin = adminClient();
  const { data, error } = await admin.rpc('expire_pending_deposits');

  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  return new Response(JSON.stringify({ expired: data ?? 0 }), {
    headers: { 'Content-Type': 'application/json' },
  });
});

