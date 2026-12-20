# Plataforma de reservas de assentos em ônibus

React + TypeScript + Vite + Tailwind 4 · Firebase (Firestore + Authentication, **plano gratuito Spark**) · Cloudflare Pages.

Não usa Cloud Functions (exigem o plano Blaze). A atomicidade das reservas vem de **transações do Firestore + regras de segurança**
(veja `docs/ARCHITECTURE.md`).

## Rodando localmente (com emuladores, sem tocar em produção)

Requisitos: Node 20+ e Java 17+ (os emuladores do Firebase precisam do Java).

```bash
npm install
cp .env.example .env.local        # e defina VITE_USE_EMULATORS=true, VITE_FIREBASE_PROJECT_ID=demo-bus-booking
npm run emulators                 # terminal 1 (Firestore + Auth)
npm run seed:emulator             # terminal 2: dados de DESENVOLVIMENTO + admin admin@example.com / admin123
npm run dev                       # terminal 3 -> http://localhost:5173  (painel em /admin/login, ou pelo link "Acesso administrativo" no rodapé)
```

Para o emulador, valores fictícios bastam em `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN` e `VITE_FIREBASE_APP_ID`.

## O que este projeto demonstra tecnicamente

- **Reserva transacional** sem backend próprio: cada assento é um documento (`trips/{id}/occupiedSeats/{n}`); a reserva e todas as ocupações são gravadas na mesma transação, e as regras do Firestore (`getAfter`/`existsAfter`) recusam qualquer combinação inconsistente, mesmo de um cliente adulterado.
- **Concorrência**: duas pessoas no mesmo assento, reservas com assentos sobrepostos e reserva × cancelamento têm no máximo um vencedor; os perdedores recebem erro controlado e nada fica parcial.
- **Cancelamento** administrativo em um único batch: status, liberação de todos os assentos e auditoria entram juntos ou não entram.
- **Falhas de rede e repetição**: a chave de idempotência é o ID da reserva (gerado no cliente e reutilizado na repetição); falha antes do envio (`NETWORK`) é distinguida de resultado desconhecido (`OUTCOME_UNKNOWN`). Limites dessa garantia em `docs/ARCHITECTURE.md`.
- **Autorização** por regras, com matriz testada (anônimo, usuário autenticado, administrador ativo e desativado).

## Scripts

| Comando | O que faz | Emulador |
|---|---|---|
| `npm run typecheck` | Verificação de tipos (app, testes e E2E) | não |
| `npm test` | Unitários e de componentes (inclui recuperação de falhas com Firestore simulado) | não |
| `npm run test:rules` | Regras, concorrência, cancelamento, recuperação de falhas e matriz de autorização | Firestore |
| `npm run e2e:install` | Baixa o Chromium do Playwright (uma vez) | não |
| `npm run test:e2e` | Playwright: fluxos do passageiro e do administrador | Auth + Firestore |
| `npm run build` | Typecheck + build de produção (`dist/`) | não |
| `npm run validate` | typecheck, testes, regras, E2E e build em sequência | Auth + Firestore |
| `npm run deploy:firebase` | Publica regras e índices do Firestore (rode `npm run test:rules` antes) | não |

Os testes de regras e E2E usam **somente** o projeto fictício `demo-bus-booking` e os emuladores locais, com travas que abortam
se o host não for local. Nunca execute testes destrutivos ou de concorrência contra o Firebase de produção. Detalhes em `docs/TESTING.md`.

## Limitações conhecidas

- Não existe reserva temporária (hold): a seleção de assentos é só local; o assento é ocupado apenas ao confirmar.
- A idempotência vale entre cliente e Firestore; sem backend confiável não há garantia contra clientes maliciosos além das regras.
- Quotas do plano Spark não são reproduzidas aqui: consulte a documentação oficial do Firebase (veja `docs/ARCHITECTURE.md`).

## Documentação

- `docs/ARCHITECTURE.md` — modelo de dados, invariantes, concorrência, idempotência, matriz de autorização, limites do plano gratuito.
- `docs/TESTING.md` — como rodar cada camada de testes, isolamento dos dados e inventário dos cenários.
- `docs/ADMIN_BOOTSTRAP.md` — criação segura do primeiro administrador.
- `docs/DEPLOY.md` — Firebase e Cloudflare Pages passo a passo.
