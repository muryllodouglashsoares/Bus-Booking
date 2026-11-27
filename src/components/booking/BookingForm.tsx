import { useState, type FormEvent } from 'react';
import { normalizePhone, validatePassengerName, validatePhone } from '../../domain/validators';
import { Alert } from '../ui/Alert';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';

interface Props {
  disabled?: boolean;
  submitting: boolean;
  serverError: string | null;
  onChange?: (value: { name: string; phone: string }) => void;
  onSubmit: (value: { name: string; phone: string }) => void;
  onBack: () => void;
}

export function BookingForm({ disabled, submitting, serverError, onChange, onSubmit, onBack }: Props) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [errors, setErrors] = useState<{ name?: string | null; phone?: string | null }>({});

  const update = (n: string, p: string) => onChange?.({ name: n, phone: normalizePhone(p) ?? p });

  function submit(e: FormEvent) {
    e.preventDefault();
    const next = { name: validatePassengerName(name), phone: validatePhone(phone) };
    setErrors(next);
    if (next.name || next.phone) return;
    onSubmit({ name, phone });
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field label="Nome completo do responsável" value={name} autoComplete="name" maxLength={100}
        error={errors.name}
        onChange={(e) => { setName(e.target.value); update(e.target.value, phone); }}
        onBlur={() => setErrors((s) => ({ ...s, name: name ? validatePassengerName(name) : s.name }))} />
      <Field label="Telefone com DDD" type="tel" inputMode="tel" value={phone} autoComplete="tel" placeholder="(83) 99999-9999"
        hint="Usaremos este número apenas para identificar a reserva."
        error={errors.phone}
        onChange={(e) => { setPhone(e.target.value); update(name, e.target.value); }}
        onBlur={() => setErrors((s) => ({ ...s, phone: phone ? validatePhone(phone) : s.phone }))} />

      {serverError && <Alert tone="error">{serverError}</Alert>}

      <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
        <Button variant="secondary" onClick={onBack} disabled={submitting}>Voltar ao mapa</Button>
        <Button type="submit" disabled={disabled || submitting}>{submitting ? 'Confirmando…' : 'Confirmar reserva'}</Button>
      </div>
    </form>
  );
}
