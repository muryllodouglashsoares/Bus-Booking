import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, type User } from 'firebase/auth';
import { auth, db } from '../services/firebase';
import { checkIsAdmin } from '../services/admin';

/**
 * - loading:    o Firebase ainda está recuperando a sessão ou verificando adminUsers/{uid} (não redirecionar).
 * - signed-out: sem sessão.
 * - not-admin:  autenticado, mas sem documento ativo em adminUsers/{uid}.
 * - error:      autenticado, mas não foi possível verificar a permissão (rede/serviço); NÃO significa "não é admin".
 * - admin:      autenticado e autorizado.
 */
export type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out' }
  | { status: 'not-admin'; user: User }
  | { status: 'error'; user: User }
  | { status: 'admin'; user: User };

interface AuthContextValue {
  state: AuthState;
  signIn: (email: string, password: string) => Promise<void>;
  signOutUser: () => Promise<void>;
  /** Repete a verificação de permissão (usado quando status === 'error'). */
  recheck: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  // Só a verificação mais recente pode atualizar o estado (evita corrida entre login/logout rápidos).
  const run = useRef(0);

  const resolve = useCallback(async (user: User | null) => {
    const mine = ++run.current;
    if (!user) return setState({ status: 'signed-out' });
    setState({ status: 'loading' });
    try {
      const admin = await checkIsAdmin(db, user.uid);
      if (mine === run.current) setState(admin ? { status: 'admin', user } : { status: 'not-admin', user });
    } catch {
      if (mine === run.current) setState({ status: 'error', user });
    }
  }, []);

  useEffect(() => onAuthStateChanged(auth, (user) => void resolve(user)), [resolve]);

  const value = useMemo<AuthContextValue>(
    () => ({
      state,
      signIn: async (email, password) => {
        await signInWithEmailAndPassword(auth, email, password);
      },
      signOutUser: () => signOut(auth),
      recheck: () => resolve(auth.currentUser),
    }),
    [state, resolve],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  return ctx;
}

/** UID do administrador autenticado (só usar dentro de rotas protegidas). */
export function useAdminUid(): string {
  const { state } = useAuth();
  if (state.status !== 'admin') throw new Error('Rota administrativa acessada sem permissão.');
  return state.user.uid;
}

export { AuthContext };
