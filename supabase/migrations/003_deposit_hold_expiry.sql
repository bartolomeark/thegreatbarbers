-- 30-minute deposit hold / auto-expiry

ALTER TABLE shop_settings
  ADD COLUMN IF NOT EXISTS deposit_hold_minutes INT NOT NULL DEFAULT 30
    CHECK (deposit_hold_minutes BETWEEN 5 AND 180);

ALTER TABLE appointments
  ADD COLUMN IF NOT EXISTS deposit_expires_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS appointments_deposit_expires_idx
  ON appointments (deposit_expires_at)
  WHERE status = 'pending_deposit';

-- Helper to cancel expired holds
CREATE OR REPLACE FUNCTION public.expire_pending_deposits()
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_count INT := 0;
BEGIN
  UPDATE appointments
  SET
    status = 'cancelled',
    cancelled_at = v_now,
    cancel_reason = 'Deposit not paid in time',
    payment_status = CASE
      WHEN payment_status = 'processing' THEN 'failed'
      ELSE payment_status
    END
  WHERE status = 'pending_deposit'
    AND deposit_expires_at IS NOT NULL
    AND deposit_expires_at <= v_now;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

