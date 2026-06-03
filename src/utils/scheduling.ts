import { addDays, addMinutes, format, isBefore, parseISO, setHours, setMinutes, startOfDay } from 'date-fns';
import type { ShopSettings } from '../types';

export function formatCents(cents: number): string {
  return `₱${(cents / 100).toFixed(2)}`;
}

export function depositAmount(settings: ShopSettings): number {
  return Math.round(settings.service_price_cents * (settings.deposit_percent / 100));
}

export function generateDaySlots(date: Date, settings: ShopSettings): Date[] {
  const slots: Date[] = [];
  let cursor = setMinutes(setHours(startOfDay(date), settings.work_start_hour), 0);
  const end = setMinutes(setHours(startOfDay(date), settings.work_end_hour), 0);

  while (isBefore(cursor, end)) {
    slots.push(new Date(cursor));
    cursor = addMinutes(cursor, settings.slot_minutes);
  }
  return slots;
}

export function slotKey(d: Date): string {
  return format(d, "yyyy-MM-dd'T'HH:mm");
}

export function canReschedule(scheduledAt: string, minDays: number): boolean {
  const cutoff = addDays(new Date(), minDays);
  return isBefore(cutoff, parseISO(scheduledAt));
}

export function findNextAvailableSlot(
  preferred: Date,
  booked: Set<string>,
  settings: ShopSettings,
  maxDays = 14,
): Date | null {
  let day = startOfDay(preferred);

  for (let d = 0; d < maxDays; d++) {
    const checkDate = addDays(day, d);
    const slots = generateDaySlots(checkDate, settings);

    for (const slot of slots) {
      if (slot < preferred && d === 0) continue;
      if (!booked.has(slotKey(slot))) return slot;
    }
  }
  return null;
}

export function isDuplicateBooking(
  name: string,
  phone: string,
  scheduledAt: string,
  existing: { client_name: string; client_phone: string; scheduled_at: string }[],
): boolean {
  const normalized = name.trim().toLowerCase();
  return existing.some(
    (a) =>
      a.client_phone === phone &&
      a.client_name.trim().toLowerCase() === normalized &&
      a.scheduled_at === scheduledAt,
  );
}
