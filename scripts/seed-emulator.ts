/**
 * Dados de DESENVOLVIMENTO para os emuladores (nunca roda em produção).
 *
 * Uso: `npm run emulators` em um terminal e `npm run seed:emulator` em outro.
 * Cria o usuário admin@example.com / admin123 (Auth) com documento em adminUsers,
 * 1 ônibus, 1 motorista e 2 viagens de exemplo.
 */
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { Timestamp, doc, setDoc, type Firestore } from 'firebase/firestore';
import { buildLayout, seatNumbersOf } from '../src/domain/layout';

const PROJECT = 'demo-bus-booking';
const FIRESTORE_HOST = process.env.FIRESTORE_EMULATOR_HOST ?? '127.0.0.1:8080';
const AUTH_HOST = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';

async function createAdminAuthUser(): Promise<string> {
  const url = `http://${AUTH_HOST}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'admin@example.com', password: 'admin123', returnSecureToken: true }),
  });
  const body = (await res.json()) as { localId?: string; error?: { message: string } };
  if (body.localId) return body.localId;
  if (body.error?.message === 'EMAIL_EXISTS') {
    const login = await fetch(url.replace('accounts:signUp', 'accounts:signInWithPassword'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'admin@example.com', password: 'admin123', returnSecureToken: true }),
    });
    return ((await login.json()) as { localId: string }).localId;
  }
  throw new Error(`Falha ao criar usuário no emulador de Auth: ${JSON.stringify(body)}`);
}

async function main() {
  const [host, port] = FIRESTORE_HOST.split(':');
  const env = await initializeTestEnvironment({ projectId: PROJECT, firestore: { host, port: Number(port) } });
  const uid = await createAdminAuthUser();
  const layout = buildLayout({ rows: 11, left: 2, right: 2, doorRow: 6 });
  const hours = (h: number) => Timestamp.fromMillis(Date.now() + h * 3600 * 1000);

  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore() as unknown as Firestore;
    await setDoc(doc(db, 'adminUsers', uid), { name: 'Administrador (dev)', active: true });
    await setDoc(doc(db, 'buses', 'bus-dev-1'), {
      plate: 'DEV1A23', label: 'Ônibus 01', category: 'Convencional', status: 'active', seatNumbers: seatNumbersOf(layout), layout,
    });
    await setDoc(doc(db, 'drivers', 'drv-dev-1'), { name: 'Motorista de Teste', active: true });
    await setDoc(doc(db, 'trips', 'trip-dev-1'), {
      busId: 'bus-dev-1', driverId: 'drv-dev-1', origin: 'Itaporanga', destination: 'João Pessoa',
      departureAt: hours(30), arrivalAt: hours(34), status: 'scheduled', acceptingReservations: true,
    });
    await setDoc(doc(db, 'trips', 'trip-dev-2'), {
      busId: 'bus-dev-1', driverId: 'drv-dev-1', origin: 'João Pessoa', destination: 'Itaporanga',
      departureAt: hours(54), arrivalAt: null, status: 'scheduled', acceptingReservations: true,
    });
  });
  await env.cleanup();
  console.log('Seed de desenvolvimento concluído. Login do painel: admin@example.com / admin123');
}

main().catch((e) => { console.error(e); process.exit(1); });
