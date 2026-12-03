/** Traduz códigos de erro do Firebase Authentication em mensagens claras, sem revelar se o e-mail existe. */
export function authErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error && 'code' in error ? String((error as { code: unknown }).code) : '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
    case 'auth/invalid-email':
      return 'E-mail ou senha incorretos.';
    case 'auth/user-disabled':
      return 'Esta conta foi desativada. Fale com quem administra o sistema.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns minutos e tente de novo.';
    case 'auth/network-request-failed':
      return 'Sem conexão com o servidor. Verifique sua internet e tente de novo.';
    case 'auth/operation-not-allowed':
      return 'O login por e-mail e senha não está ativado no Firebase (Authentication > Método de login).';
    case 'auth/invalid-api-key':
    case 'auth/api-key-not-valid.-please-pass-a-valid-api-key.':
    case 'auth/configuration-not-found':
      return 'A configuração do Firebase está incorreta neste ambiente. Revise as variáveis VITE_FIREBASE_*.';
    default:
      return 'Não foi possível entrar agora. Tente novamente.';
  }
}
