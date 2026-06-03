import { supabase } from './supabase';

export async function startDepositCheckout(appointmentId: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('create-checkout-session', {
    body: { appointmentId },
  });

  if (error) {
    console.error(error);
    return error.message;
  }

  const url = (data as { url?: string })?.url;
  if (!url) return 'Could not start payment. Is Stripe configured?';
  window.location.href = url;
  return null;
}

export async function processEmergencyRefund(emergencyId: string): Promise<string | null> {
  const { data, error } = await supabase.functions.invoke('process-refund', {
    body: { emergencyId },
  });
  if (error) return error.message;
  if ((data as { error?: string })?.error) return (data as { error: string }).error;
  return null;
}
