import { describe, expect, it } from 'vitest';
import { authErrorMessage } from '../../src/auth/errors';

describe('authErrorMessage', () => {
  it.each(['auth/invalid-credential', 'auth/wrong-password', 'auth/user-not-found', 'auth/invalid-email'])(
    '%s vira a mesma mensagem (não revela se o e-mail existe)',
    (code) => expect(authErrorMessage({ code })).toBe('E-mail ou senha incorretos.'),
  );
  it('diferencia bloqueio por tentativas, rede e conta desativada', () => {
    expect(authErrorMessage({ code: 'auth/too-many-requests' })).toMatch(/muitas tentativas/i);
    expect(authErrorMessage({ code: 'auth/network-request-failed' })).toMatch(/conexão/i);
    expect(authErrorMessage({ code: 'auth/user-disabled' })).toMatch(/desativada/i);
  });
  it('erros desconhecidos têm mensagem genérica', () => {
    expect(authErrorMessage(new Error('x'))).toMatch(/não foi possível entrar/i);
    expect(authErrorMessage(null)).toMatch(/não foi possível entrar/i);
  });
});
