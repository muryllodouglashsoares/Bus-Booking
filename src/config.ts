export const COMPANY = {
  name: import.meta.env.VITE_COMPANY_NAME || 'Rota Certa',
  phone: import.meta.env.VITE_COMPANY_PHONE || '',
  email: import.meta.env.VITE_COMPANY_EMAIL || '',
  about:
    'Organizamos viagens rodoviárias entre cidades com horários claros, ônibus identificados e reserva simples, direto no mapa de assentos.',
} as const;
