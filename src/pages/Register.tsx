import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { Card } from '../components/Card';
import type { UserRole } from '../types';
import { isValidPhone, normalizePhone } from '../utils/phone';

export function Register() {
  const { signUp } = useAuth();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('client');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isValidPhone(phone)) {
      setError('Enter a valid Philippine mobile number (e.g. 09171234567).');
      return;
    }

    setLoading(true);
    const err = await signUp(email, password, fullName, role, normalizePhone(phone));
    setLoading(false);
    if (err) setError(err);
    else {
      alert('Check your email to confirm your account, then sign in.');
      navigate('/login');
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <Card title="Create account">
        <p className="text-sm text-cream/60 mb-4">
          Email and mobile are required — we notify you and your barber before each appointment.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <label className="block text-sm">
            <span className="text-cream/80">Account type</span>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as UserRole)}
              className="mt-1 w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
            >
              <option value="client">Client</option>
              <option value="barber">Barber</option>
              <option value="head">Head (admin)</option>
            </select>
          </label>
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
            placeholder="Mobile (09XXXXXXXXX) *"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
          <input
            type="email"
            className="w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
            placeholder="Email *"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <input
            type="password"
            className="w-full px-3 py-2 rounded-lg bg-ink border border-gold/30"
            placeholder="Password (min 6)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            minLength={6}
            required
          />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-gold text-ink font-semibold disabled:opacity-50"
          >
            {loading ? 'Creating…' : 'Register'}
          </button>
        </form>
        <p className="mt-4 text-sm text-center text-cream/60">
          <Link to="/login" className="text-gold-light hover:underline">
            Back to sign in
          </Link>
        </p>
      </Card>
    </div>
  );
}
