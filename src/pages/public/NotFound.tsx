import { Link } from 'react-router-dom';

export function NotFound() {
  return (
    <div className="mx-auto max-w-xl px-4 py-20 text-center">
      <h1 className="text-3xl font-bold text-brand-800">Página não encontrada</h1>
      <p className="mt-2 text-muted">O endereço acessado não existe.</p>
      <Link to="/" className="mt-6 inline-block font-semibold text-brand-700 underline">Voltar ao início</Link>
    </div>
  );
}
