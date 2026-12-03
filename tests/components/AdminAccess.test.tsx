import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { User } from 'firebase/auth';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthContext, type AuthState } from '../../src/auth/AuthContext';

vi.mock('../../src/services/firebase', () => ({ auth: {}, db: {} }));
vi.mock('../../src/pages/admin/AdminLayout', async () => {
  const { Outlet } = await import('react-router-dom');
  return { AdminLayout: () => <div><span>layout admin</span><Outlet /></div> };
});
vi.mock('../../src/pages/admin/Dashboard', () => ({ Dashboard: () => <p>Painel</p> }));
vi.mock('../../src/pages/admin/TripsAdmin', () => ({ TripsAdmin: () => <p>Viagens admin</p> }));
vi.mock('../../src/pages/admin/TripEditor', () => ({ TripEditor: () => null }));
vi.mock('../../src/pages/admin/TripReservations', () => ({ TripReservations: () => null }));
vi.mock('../../src/pages/admin/BusesAdmin', () => ({ BusesAdmin: () => null }));
vi.mock('../../src/pages/admin/DriversAdmin', () => ({ DriversAdmin: () => null }));

const { default: AdminRoutes } = await import('../../src/pages/admin/AdminRoutes');
const { PublicLayout } = await import('../../src/pages/public/PublicLayout');

const user = { uid: 'u1', email: 'alguem@exemplo.com' } as User;

function renderAt(path: string, state: AuthState, over: Partial<React.ContextType<typeof AuthContext> & object> = {}) {
  const value = { state, signIn: vi.fn().mockResolvedValue(undefined), signOutUser: vi.fn().mockResolvedValue(undefined), recheck: vi.fn().mockResolvedValue(undefined), ...over };
  render(
    <AuthContext.Provider value={value}>
      <MemoryRouter initialEntries={[path]}>
        <Routes><Route path="admin/*" element={<AdminRoutes />} /></Routes>
      </MemoryRouter>
    </AuthContext.Provider>,
  );
  return value;
}

describe('proteção das rotas administrativas', () => {
  it('sem sessão: rota protegida redireciona para o login', () => {
    renderAt('/admin/viagens', { status: 'signed-out' });
    expect(screen.getByRole('heading', { name: 'Acesso administrativo' })).toBeInTheDocument();
    expect(screen.queryByText('Viagens admin')).not.toBeInTheDocument();
  });

  it('enquanto o Firebase verifica a sessão não redireciona', () => {
    renderAt('/admin/viagens', { status: 'loading' });
    expect(screen.getByRole('status')).toHaveTextContent(/verificando acesso/i);
    expect(screen.queryByRole('heading', { name: 'Acesso administrativo' })).not.toBeInTheDocument();
  });

  it('autenticado sem privilégio de administrador: vê aviso de acesso não autorizado e não entra', () => {
    renderAt('/admin', { status: 'not-admin', user });
    expect(screen.getByRole('alert')).toHaveTextContent(/não está autorizado/i);
    expect(screen.getByRole('button', { name: /sair desta conta/i })).toBeInTheDocument();
    expect(screen.queryByText('Painel')).not.toBeInTheDocument();
  });

  it('falha ao verificar permissão não é tratada como "não é admin" e permite tentar de novo', async () => {
    const v = renderAt('/admin', { status: 'error', user });
    expect(screen.getByRole('alert')).toHaveTextContent(/não foi possível verificar/i);
    await userEvent.click(screen.getByRole('button', { name: /tentar novamente/i }));
    expect(v.recheck).toHaveBeenCalled();
  });

  it('administrador autorizado acessa o painel e, em /admin/login, é enviado ao painel', () => {
    renderAt('/admin/login', { status: 'admin', user });
    expect(screen.getByText('Painel')).toBeInTheDocument();
  });
});

describe('tela de login', () => {
  it('valida campos obrigatórios sem chamar o Firebase', async () => {
    const v = renderAt('/admin/login', { status: 'signed-out' });
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(screen.getByText('Informe o e-mail.')).toBeInTheDocument();
    expect(screen.getByText('Informe a senha.')).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('E-mail'), 'invalido');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(screen.getByText('Informe um e-mail válido.')).toBeInTheDocument();
    expect(v.signIn).not.toHaveBeenCalled();
  });

  it('envia credenciais e mostra mensagem compreensível quando estão incorretas', async () => {
    const signIn = vi.fn().mockRejectedValue({ code: 'auth/invalid-credential' });
    renderAt('/admin/login', { status: 'signed-out' }, { signIn });
    await userEvent.type(screen.getByLabelText('E-mail'), ' admin@exemplo.com ');
    await userEvent.type(screen.getByLabelText('Senha'), 'errada');
    await userEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('E-mail ou senha incorretos.'));
    expect(signIn).toHaveBeenCalledWith('admin@exemplo.com', 'errada');
  });

  it('alterna a visibilidade da senha', async () => {
    renderAt('/admin/login', { status: 'signed-out' });
    const input = screen.getByLabelText('Senha');
    expect(input).toHaveAttribute('type', 'password');
    await userEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }));
    expect(input).toHaveAttribute('type', 'text');
    await userEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }));
    expect(input).toHaveAttribute('type', 'password');
  });
});

describe('rodapé público', () => {
  it('oferece o acesso administrativo apontando para /admin/login', () => {
    render(
      <MemoryRouter initialEntries={['/viagens']}>
        <Routes><Route element={<PublicLayout />}><Route path="viagens" element={<p>conteúdo</p>} /></Route></Routes>
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: /acesso administrativo/i })).toHaveAttribute('href', '/admin/login');
  });
});
