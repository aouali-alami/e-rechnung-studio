import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import { apolloClient } from './apollo';
import {
  getSession,
  logout as endSession,
  onSessionChange,
  postJson,
  refreshSession,
  type Session,
  setSession,
} from './session';

interface AuthState {
  session: Session | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<Session>;
  signUp: (input: {
    name: string;
    email: string;
    password: string;
    organizationName: string;
    locale: string;
  }) => Promise<Session>;
  acceptInvitation: (input: { token: string; name: string; password: string }) => Promise<Session>;
  switchOrganization: (organizationId: string) => Promise<void>;
  logout: () => Promise<void>;
  canWrite: boolean;
  isOwner: boolean;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setState] = useState<Session | null>(getSession());
  const [loading, setLoading] = useState(true);

  useEffect(() => onSessionChange(setState), []);
  useEffect(() => {
    void refreshSession().finally(() => setLoading(false));
  }, []);

  // Renew the access token a minute before it expires.
  useEffect(() => {
    if (!session) return undefined;
    const timer = setTimeout(
      () => void refreshSession(),
      Math.max(10, session.expiresIn - 60) * 1000,
    );
    return () => clearTimeout(timer);
  }, [session]);

  const start = useCallback(async (promise: Promise<Session>) => {
    const next = await promise;
    await apolloClient.clearStore();
    setSession(next);
    return next;
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      session,
      loading,
      login: (email, password) => start(postJson<Session>('/auth/login', { email, password })),
      signUp: (input) => start(postJson<Session>('/auth/signup', input)),
      acceptInvitation: (input) => start(postJson<Session>('/auth/invitations/accept', input)),
      switchOrganization: async (organizationId) => {
        await apolloClient.clearStore();
        await refreshSession(organizationId);
      },
      logout: async () => {
        await endSession();
        await apolloClient.clearStore();
      },
      canWrite: session?.role === 'OWNER' || session?.role === 'ACCOUNTANT',
      isOwner: session?.role === 'OWNER',
    }),
    [session, loading, start],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth outside AuthProvider');
  return context;
}
