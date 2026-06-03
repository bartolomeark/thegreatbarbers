import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { Card } from '../components/Card';
import { hasValidContact } from './AccountContact';

export function Login() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const goToDashboard = (role: string | undefined) => {
    if (role === 'head') navigate('/head');
    else if (role === 'barber') navigate('/barber');
    else navigate('/client');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const err = await signIn(email, password);
    if (err) {
      setLoading(false);
      setError(err);
      return;
    }

    const { data: sess } = await supabase.auth.getSession();
    const uid = sess.session?.user?.id;
    if (!uid) {
      setLoading(false);
      navigate('/account/contact');
      return;
    }

    const { data: p } = await supabase.from('profiles').select('*').eq('id', uid).single();
    setLoading(false);

    if (!hasValidContact(p as Parameters<typeof hasValidContact>[0])) {
      navigate('/account/contact');
      return;
    }

    goToDashboard((p as { role?: string })?.role);
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12">
      <Card title="Sign in">
        <p className="text-sm text-cream/60 mb-4">
          Use the email and password you registered with. After login, confirm your phone number
          so we can send appointment reminders.
        </p>
        <form onSubmit={handleSubmit} className="space-y-4">
          <Field label="Email" type="email" value={email} onChange={setEmail} required />
          <Field
            label="Password"
            type="password"
            value={password}
            onChange={setPassword}
            required
          />
          {error && <p className="text-red-400 text-sm">{error}</p>}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-gold text-ink font-semibold disabled:opacity-50"
          >
            {loading ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
        <p className="mt-4 text-sm text-cream/60 text-center">
          New account?{' '}
          <Link to="/register" className="text-gold-light hover:underline">
            Register
          </Link>
        </p>
      </Card>
    </div>
  );
}

function Field({
  label,
  type,
  value,
  onChange,
  required,
}: {
  label: string;
  type: string;
  value: string;
  onChange: (v: string) => void;
  required?: boolean;
}) {
  return (
    <label className="block text-sm">
      <span className="text-cream/80">{label}</span>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        required={required}
        className="mt-1 w-full px-3 py-2 rounded-lg bg-ink border border-gold/30 focus:border-gold outline-none"
      />
    </label>
  );
}
