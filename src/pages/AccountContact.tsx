import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Card } from '../components/Card';
import { isValidPhone, normalizePhone } from '../utils/phone';

export function AccountContact() {
  const { profile, user, updateContact, loading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const returnTo = params.get('return') ?? '/';

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notifyEmail, setNotifyEmail] = useState(true);
  const [notifySms, setNotifySms] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setFullName(profile.full_name);
      setPhone(profile.phone ?? '');
      setEmail(profile.email ?? user?.email ?? '');
      setNotifyEmail(profile.notify_email ?? true);
      setNotifySms(profile.notify_sms ?? true);
    }
  }, [profile, user]);

  const dashboardForRole = () => {
    if (profile?.role === 'head') return '/head';
    if (profile?.role === 'barber') return '/barber';
    if (profile?.role === 'client') return '/client';
    return returnTo;
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isValidPhone(phone)) {
      setError('Enter a valid Philippine mobile number (e.g. 09171234567).');
      return;
    }
    if (!email.includes('@')) {
      setError('Enter a valid email address.');
      return;
    }

    setSaving(true);
    const err = await updateContact({
      fullName: fullName.trim(),
      phone: normalizePhone(phone),
      email: email.trim().toLowerCase(),
      notifyEmail,
      notifySms,
    });
    setSaving(false);

    if (err) setError(err);
    else navigate(dashboardForRole());
  };

  if (loading) {
    return <p className="text-center py-12 text-gold">Loading…</p>;
  }

  if (!user) {
    navigate('/login');
    return null;
  }

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <Card title="Contact details for notifications">
        <p className="text-sm text-cream/70 mb-4">
          We use your email and phone to remind you and your barber before each appointment
          (24 hours and 2 hours ahead).
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <input
            className="w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
            placeholder="Full name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            required
          />
          <input
            type="tel"
            className="w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
            placeholder="Mobile (09XXXXXXXXX)"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <input
            type="email"
            className="w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={notifyEmail}
              onChange={(e) => setNotifyEmail(e.target.checked)}
            />
            Email reminders
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={notifySms}
              onChange={(e) => setNotifySms(e.target.checked)}
            />
            SMS reminders
          </label>
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={saving}
            className="w-full py-2.5 rounded-lg bg-gold text-ink font-semibold disabled:opacity-50"
          >
            {saving ? 'Saving…' : 'Save & continue'}
          </button>
        </form>
      </Card>
    </div>
  );
}

export function hasValidContact(profile: {
  phone: string | null;
  email: string | null;
} | null): boolean {
  if (!profile) return false;
  return Boolean(profile.phone && profile.email && isValidPhone(profile.phone));
}
