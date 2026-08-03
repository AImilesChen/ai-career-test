'use client';

import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { api, type Session } from '@/lib/api';

type SessionStatus = 'loading' | 'ready' | 'failed';
type SessionContextValue = {
  session: Session | null;
  status: SessionStatus;
  setSession: (session: Session) => void;
};

const SessionContext = createContext<SessionContextValue>({
  session: null,
  status: 'loading',
  setSession: () => undefined,
});

export function SessionProvider({ children, initialSession }: { children: React.ReactNode; initialSession?: Session }) {
  const [session, setSession] = useState<Session | null>(initialSession ?? null);
  const [status, setStatus] = useState<SessionStatus>(initialSession ? 'ready' : 'loading');

  useEffect(() => {
    if (initialSession) return;
    let active = true;
    api.getSession()
      .then((value) => {
        if (!active) return;
        setSession(value);
        setStatus('ready');
      })
      .catch(() => {
        if (!active) return;
        setStatus('failed');
      });
    return () => { active = false; };
  }, [initialSession]);

  const value = useMemo(() => ({ session, status, setSession }), [session, status]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSessionState(): SessionContextValue {
  return useContext(SessionContext);
}
