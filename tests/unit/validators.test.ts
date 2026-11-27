import { describe, expect, it } from 'vitest';
import { normalizeName, normalizePhone, validatePassengerName, validatePhone } from '../../src/domain/validators';

describe('telefone', () => {
  it('normaliza telefones brasileiros para E.164', () => {
    expect(normalizePhone('(83) 99999-8888')).toBe('+5583999998888');
    expect(normalizePhone('+55 83 99999-8888')).toBe('+5583999998888');
  });
  it('rejeita números inválidos', () => {
    expect(normalizePhone('12345')).toBeNull();
    expect(validatePhone('abc')).not.toBeNull();
  });
});

describe('nome', () => {
  it('exige nome e sobrenome', () => {
    expect(validatePassengerName('Maria')).not.toBeNull();
    expect(validatePassengerName('Maria Silva')).toBeNull();
  });
  it('normaliza espaços', () => {
    expect(normalizeName('  Maria   Silva ')).toBe('Maria Silva');
  });
});
