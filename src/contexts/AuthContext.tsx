import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type { Profile, UserRole } from '../types';
import { normalizePhone } from '../utils/phone';

interface ContactUpdate {
  fullName: string;
  phone: string;
  email: string;
  notifyEmail: boolean;
  notifySms: boolean;
}

interface AuthState {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    role: UserRole,
    phone: string,
  ) => Promise<string | null>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  updateContact: (data: ContactUpdate) => Promise<string | null>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  const loadProfile = useCallback(async (userId: string) => {
    const { data, error } = await supabase
      .from('profiles')
      .select('*')
      .eq('id', userId)
      .single();
    if (!error && data) setProfile(data as Profile);
    else setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (user) await loadProfile(user.id);
  }, [user, loadProfile]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setUser(data.session?.user ?? null);
      if (data.session?.user) loadProfile(data.session.user.id).finally(() => setLoading(false));
      else setLoading(false);
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, sess) => {
      setSession(sess);
      setUser(sess?.user ?? null);
      if (sess?.user) loadProfile(sess.user.id);
      else setProfile(null);
    });

    return () => sub.subscription.unsubscribe();
  }, [loadProfile]);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    });
    return error?.message ?? null;
  };

  const signUp = async (
    email: string,
    password: string,
    fullName: string,
    role: UserRole,
    phone: string,
  ) => {
    const normalizedPhone = normalizePhone(phone);
    const normalizedEmail = email.trim().toLowerCase();

    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: {
          full_name: fullName,
          role,
          phone: normalizedPhone,
        },
      },
    });
    if (error) return error.message;
    if (!data.user) return 'Sign up failed';

    const { error: profileError } = await supabase.from('profiles').upsert({
      id: data.user.id,
      role,
      full_name: fullName,
      phone: normalizedPhone,
      email: normalizedEmail,
      notify_email: true,
      notify_sms: true,
      contact_verified_at: new Date().toISOString(),
    });

    if (profileError) return profileError.message;

    if (role === 'barber') {
      await supabase.from('barbers').insert({
        profile_id: data.user.id,
        display_name: fullName,
      });
    }

    return null;
  };

  const updateContact = async (data: ContactUpdate) => {
    if (!user) return 'Not signed in';

    const phone = normalizePhone(data.phone);
    const email = data.email.trim().toLowerCase();

    const { error: authError } = await supabase.auth.updateUser({ email });
    if (authError) return authError.message;

    const { error } = await supabase
      .from('profiles')
      .update({
        full_name: data.fullName,
        phone,
        email,
        notify_email: data.notifyEmail,
        notify_sms: data.notifySms,
        contact_verified_at: new Date().toISOString(),
      })
      .eq('id', user.id);

    if (error) return error.message;
    await loadProfile(user.id);
    return null;
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setProfile(null);
  };

  const value = useMemo(
    () => ({
      user,
      session,
      profile,
      loading,
      signIn,
      signUp,
      signOut,
      refreshProfile,
      updateContact,
    }),
    [user, session, profile, loading, refreshProfile, updateContact],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
