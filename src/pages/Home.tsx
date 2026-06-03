import { Link } from 'react-router-dom';
import { isSupabaseConfigured } from '../lib/supabase';

export function Home() {
  return (
    <div className="max-w-4xl mx-auto px-4 py-16 text-center">
      <h1 className="text-4xl md:text-5xl font-bold text-gold-light mb-4">
        The Great Barbers
      </h1>
      <p className="text-lg text-cream/80 mb-8 max-w-2xl mx-auto">
        Book your barber, pay a deposit, and get a guaranteed slot. Barbers track
        sessions and walk-ins. Head oversees performance and emergencies.
      </p>
      <div className="flex flex-wrap justify-center gap-4">
        <Link
          to="/book"
          className="px-6 py-3 rounded-lg bg-gold text-ink font-semibold hover:bg-gold-light transition"
        >
          Book a haircut
        </Link>
        <Link
          to="/login"
          className="px-6 py-3 rounded-lg border border-gold/50 hover:bg-gold/10 transition"
        >
          Staff login
        </Link>
      </div>
      {!isSupabaseConfigured && (
        <p className="mt-10 text-amber-400/90 text-sm max-w-md mx-auto">
          Supabase is not configured yet. Copy <code className="text-gold">.env.example</code>{' '}
          to <code className="text-gold">.env</code> and run the SQL migration in your Supabase
          project.
        </p>
      )}
      <div className="mt-16 grid md:grid-cols-3 gap-6 text-left">
        <Feature
          title="Clients"
          desc="Pick barber, date & time. No double booking. Half deposit. Reschedule 3+ days ahead. Rate your barber."
        />
        <Feature
          title="Barbers"
          desc="See your schedule, complete sessions, track walk-in tokens, rate clients, request emergency cancel."
        />
        <Feature
          title="Head"
          desc="Verify counts, approve emergencies, broadcast messages, view monthly stats & top performers."
        />
      </div>
    </div>
  );
}

function Feature({ title, desc }: { title: string; desc: string }) {
  return (
    <div className="rounded-xl border border-gold/20 bg-ink-soft p-5">
      <h3 className="text-gold-light font-semibold mb-2">{title}</h3>
      <p className="text-sm text-cream/70">{desc}</p>
    </div>
  );
}
