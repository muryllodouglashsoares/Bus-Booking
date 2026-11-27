import { parsePhoneNumberFromString } from 'libphonenumber-js';

/** Normaliza telefone para E.164 (ex.: +5583999998888). Números sem país são tratados como brasileiros. */
export function normalizePhone(input: string): string | null {
  const parsed = parsePhoneNumberFromString(input.trim(), 'BR');
  return parsed && parsed.isValid() ? parsed.number : null;
}

export function normalizeName(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

/** Retorna uma mensagem de erro ou null se o nome for válido. */
export function validatePassengerName(input: string): string | null {
  const name = normalizeName(input);
  if (name.length < 3) return 'Informe o nome completo.';
  if (name.length > 100) return 'O nome deve ter no máximo 100 caracteres.';
  if (name.split(' ').length < 2) return 'Informe nome e sobrenome.';
  return null;
}

export function validatePhone(input: string): string | null {
  return normalizePhone(input) ? null : 'Informe um telefone válido com DDD.';
}

/** Máscara de exibição para telefones brasileiros E.164; outros países são exibidos como estão. */
export function formatPhoneDisplay(e164: string): string {
  const parsed = parsePhoneNumberFromString(e164);
  if (!parsed) return e164;
  return parsed.country === 'BR' ? parsed.formatNational() : parsed.formatInternational();
}
