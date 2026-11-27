import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { toDateInput } from '../../domain/format';
import { db } from '../../services/firebase';
import { listUpcomingCities } from '../../services/trips';
import { Field } from '../ui/Field';
import { Button } from '../ui/Button';

interface Props {
  initial?: { origin?: string; destination?: string; date?: string };
}

/** Formulário de busca (landing e consulta). Leva os filtros preenchidos para /viagens pela URL. */
export function SearchForm({ initial }: Props) {
  const navigate = useNavigate();
  const [origin, setOrigin] = useState(initial?.origin ?? '');
  const [destination, setDestination] = useState(initial?.destination ?? '');
  const [date, setDate] = useState(initial?.date ?? '');
  const [cities, setCities] = useState<{ origins: string[]; destinations: string[] }>({ origins: [], destinations: [] });

  useEffect(() => {
    let alive = true;
    listUpcomingCities(db).then((c) => alive && setCities(c)).catch(() => undefined); // sugestões são opcionais
    return () => { alive = false; };
  }, []);

  function submit(e: FormEvent) {
    e.preventDefault();
    const params = new URLSearchParams();
    if (origin.trim()) params.set('origem', origin.trim());
    if (destination.trim()) params.set('destino', destination.trim());
    if (date) params.set('data', date);
    navigate(`/viagens${params.size ? `?${params}` : ''}`);
  }

  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_12rem_auto] lg:items-end" aria-label="Buscar viagens">
      <Field label="Origem" value={origin} onChange={(e) => setOrigin(e.target.value)} list="cidades-origem" placeholder="Cidade de partida" autoComplete="off" />
      <Field label="Destino" value={destination} onChange={(e) => setDestination(e.target.value)} list="cidades-destino" placeholder="Cidade de chegada" autoComplete="off" />
      <Field label="Data" type="date" value={date} min={toDateInput(new Date())} onChange={(e) => setDate(e.target.value)} />
      <Button type="submit" className="sm:col-span-2 lg:col-span-1">Consultar viagens</Button>
      <datalist id="cidades-origem">{cities.origins.map((c) => <option key={c} value={c} />)}</datalist>
      <datalist id="cidades-destino">{cities.destinations.map((c) => <option key={c} value={c} />)}</datalist>
    </form>
  );
}
