import { useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';

export function Login() {
  const { state, signIn, signOutUser } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (state.status === 'admin') return <Navigate to="/admin" replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch {
      setError('E-mail ou senha incorretos.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <h1 className="text-3xl font-bold text-brand-800">Acesso administrativo</h1>
      <p className="mt-1 text-muted">Entre com a conta de administrador. Não há cadastro público.</p>

      {state.status === 'not-admin' && (
        <div className="mt-6 space-y-3">
          <Alert tone="error">Esta conta não tem permissão de administrador.</Alert>
          <Button variant="secondary" onClick={() => void signOutUser()}>Sair desta conta</Button>
        </div>
      )}

      <form onSubmit={submit} className="mt-6 flex flex-col gap-4" noValidate>
        <Field label="E-mail" type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <Field label="Senha" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        {error && <Alert tone="error">{error}</Alert>}
        <Button type="submit" disabled={busy || !email || !password}>{busy ? 'Entrando…' : 'Entrar'}</Button>
      </form>
    </div>
  );
}
