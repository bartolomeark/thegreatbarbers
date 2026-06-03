import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import type { ShopSettings } from '../types';

const defaults: ShopSettings = {
  id: 1,
  service_price_cents: 50000,
  deposit_percent: 50,
  deposit_hold_minutes: 30,
  min_reschedule_days: 3,
  slot_minutes: 30,
  work_start_hour: 9,
  work_end_hour: 18,
};

export function useShopSettings() {
  const [settings, setSettings] = useState<ShopSettings>(defaults);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    supabase
      .from('shop_settings')
      .select('*')
      .eq('id', 1)
      .single()
      .then(({ data }) => {
        if (data) setSettings(data as ShopSettings);
        setLoading(false);
      });
  }, []);

  return { settings, loading };
}
