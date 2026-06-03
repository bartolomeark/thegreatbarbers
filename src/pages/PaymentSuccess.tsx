import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Card } from '../components/Card';
import { supabase } from '../lib/supabase';

export function PaymentSuccess() {
  const [params] = useSearchParams();
  const sessionId = params.get('session_id');
  const [status, setStatus] = useState<'waiting' | 'confirmed' | 'error'>('waiting');

  useEffect(() => {
    if (!sessionId) {
      setStatus('error');
      return;
    }

    let attempts = 0;
    const poll = async () => {
      const { data } = await supabase
        .from('appointments')
        .select('status, payment_status')
        .eq('stripe_checkout_session_id', sessionId)
        .maybeSingle();

      if (data?.status === 'confirmed' && data.payment_status === 'paid') {
        setStatus('confirmed');
        return;
      }

      attempts += 1;
      if (attempts < 15) setTimeout(poll, 2000);
      else setStatus('error');
    };

    poll();
  }, [sessionId]);

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <Card title="Payment">
        {status === 'waiting' && (
          <p className="text-cream/80">Confirming your secure payment with Stripe…</p>
        )}
        {status === 'confirmed' && (
          <>
            <p className="text-green-400 mb-4">
              Deposit paid successfully. Your appointment is confirmed. You will receive email/SMS
              reminders before your visit.
            </p>
            <Link to="/client" className="text-gold-light hover:underline">
              View my appointments
            </Link>
          </>
        )}
        {status === 'error' && (
          <>
            <p className="text-amber-300 mb-4">
              Payment received but confirmation is still processing. Check My Appointments in a
              minute, or contact the shop if it stays pending.
            </p>
            <Link to="/client" className="text-gold-light hover:underline">
              My appointments
            </Link>
          </>
        )}
      </Card>
    </div>
  );
}
