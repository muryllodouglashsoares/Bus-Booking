import { useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';
import { authErrorMessage } from '../../auth/errors';
import { Alert } from '../../components/ui/Alert';
import { Button } from '../../components/ui/Button';
import { Field } from '../../components/ui/Field';
import { EyeIcon, EyeOffIcon, LockIcon } from '../../components/ui/Icons';
import { Logo } from '../../components/ui/Logo';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Só aceita voltar para rotas internas do painel (evita redirecionamento para fora ou para o próprio login). */
function safeDestination(from: unknown): string {
  return typeof from === 'string' && /^\/admin(\/|$)/.test(from) && !from.startsWith('/admin/login') ? from : '/admin';
}

export function Login() {
  const { state, signIn, signOutUser, recheck } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (state.status === 'admin') {
    return <Navigate to={safeDestination((location.state as { from?: unknown } | null)?.from)} replace />;
  }

  // Também ocupado enquanto o Firebase recupera a sessão / verifica adminUsers/{uid} depois do login.
  const busy = submitting || state.status === 'loading';

  async function submit(e: FormEvent) {
    e.preventDefault();
    const next: typeof errors = {};
    if (!email.trim()) next.email = 'Informe o e-mail.';
    else if (!EMAIL_PATTERN.test(email.trim())) next.email = 'Informe um e-mail válido.';
    if (!password) next.password = 'Informe a senha.';
    setErrors(next);
    setFormError(null);
    if (next.email || next.password) return;

    setSubmitting(true);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setFormError(authErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  const signedInWithoutAccess = state.status === 'not-admin' || state.status === 'error';

  return (
    <div className="admin-shell grid min-h-dvh md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <meta name="robots" content="noindex" />
      <title>Acesso administrativo</title>

      <aside className="relative overflow-hidden bg-brand-900 bg-[radial-gradient(90%_60%_at_0%_0%,rgb(19_166_181/0.28),transparent_60%),linear-gradient(160deg,#101d36_0%,#19365b_130%)] px-6 py-5 text-white md:flex md:flex-col md:justify-between md:px-12 md:py-10">
        <div className="flex items-center justify-between">
          <Link to="/" aria-label="Voltar ao site" className="rounded-sm"><Logo /></Link>
          <Link to="/" className="rounded-md px-3 py-2 text-sm font-semibold text-brand-100 hover:bg-white/10 md:hidden">Voltar ao site</Link>
        </div>

        {/* A rota que termina no destino âmbar, a mesma ideia da marca. */}
        <svg aria-hidden="true" viewBox="0 0 400 520" preserveAspectRatio="xMidYMid slice"
          className="pointer-events-none absolute inset-0 hidden h-full w-full md:block">
          <path d="M-20 470 C 120 470, 120 330, 220 320 S 330 230, 270 150 S 300 60, 340 70"
            fill="none" stroke="rgba(255,255,255,.22)" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 14" />
          <circle cx="340" cy="70" r="9" fill="#13a6b5" />
          <circle cx="340" cy="70" r="20" fill="none" stroke="#13a6b5" strokeOpacity=".35" />
        </svg>

        <div className="relative hidden md:block">
          <h2 className="max-w-[16ch] text-4xl font-extrabold leading-tight tracking-tight">Painel de operação</h2>
          <p className="mt-3 max-w-[38ch] text-brand-100">Viagens, ônibus, motoristas e reservas em um só lugar.</p>
        </div>
      </aside>

      <main className="flex items-center bg-canvas px-4 py-10 sm:px-10">
        <div className="animate-page-in mx-auto w-full max-w-md rounded-lg border border-line bg-surface p-6 shadow-card sm:p-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-ops-cyan-soft px-3 py-1 text-ops-cyan-dark"><LockIcon width={16} height={16} /><span className="text-sm font-semibold">Área restrita</span></div>
          <h1 className="mt-3 text-2xl font-bold tracking-tight text-ops-ink sm:text-3xl">Acesso administrativo</h1>
          <p className="mt-1 text-muted">Entre com a conta de administrador. Não há cadastro público.</p>

          {signedInWithoutAccess ? (
            <div className="mt-6 space-y-3">
              {state.status === 'not-admin' ? (
                <Alert tone="error">
                  O acesso de <strong>{state.user.email}</strong> ao painel não está autorizado. A conta existe, mas não é de administrador ou foi desativada.
                </Alert>
              ) : (
                <Alert tone="error">Não foi possível verificar suas permissões agora. Verifique a conexão e tente novamente.</Alert>
              )}
              <div className="flex flex-wrap gap-3">
                {state.status === 'error' && <Button onClick={() => void recheck()}>Tentar novamente</Button>}
                <Button variant="secondary" onClick={() => void signOutUser()}>Sair desta conta</Button>
              </div>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-6 flex flex-col gap-4" noValidate>
              <Field label="E-mail" type="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false}
                value={email} onChange={(e) => setEmail(e.target.value)} error={errors.email} disabled={busy} required />
              <Field label="Senha" type={showPassword ? 'text' : 'password'} autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)} error={errors.password} disabled={busy} required
                trailing={
                  <button type="button" onClick={() => setShowPassword((v) => !v)} aria-pressed={showPassword}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="mr-1 inline-flex size-10 items-center justify-center rounded-md text-muted hover:text-brand-700">
                    {showPassword ? <EyeOffIcon /> : <EyeIcon />}
                  </button>
                } />
              {formError && <Alert tone="error">{formError}</Alert>}
              <Button type="submit" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</Button>
            </form>
          )}

          <p className="mt-8 text-sm"><Link to="/" className="font-semibold text-brand-700 underline underline-offset-2 hover:text-ops-cyan-dark">Voltar ao site</Link></p>
        </div>
      </main>
    </div>
  );
}
