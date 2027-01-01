# Testes

Este documento descreve **somente os cenários que existem no repositório**. Dizer que um cenário "existe" não é dizer que ele
passou: a coluna "Onde roda" indica o que exige emulador. Os testes de regras e E2E dependem do Firebase Emulator Suite
(Java + `firebase-tools`) e do Chromium do Playwright; sem eles, rode apenas as camadas 1 e 2.

## Segurança: nada toca o Firebase de produção

Testes de concorrência e destrutivos **nunca** devem rodar contra produção. Cinco travas independentes:

1. **Projeto fictício**: todos os scripts usam `--project demo-bus-booking`. Projetos `demo-*` são o padrão do Firebase para uso
   somente com emuladores (não correspondem a um projeto real na nuvem).
2. **`firebase emulators:exec`**: sobe os emuladores, define `FIRESTORE_EMULATOR_HOST` / `FIREBASE_AUTH_EMULATOR_HOST`, roda o
   comando e derruba tudo ao final.
3. **`tests/rules/guard.ts`** (via `setupFiles` de `vitest.rules.config.ts`): aborta a suíte se `FIRESTORE_EMULATOR_HOST` não
   estiver definido ou não apontar para `127.0.0.1`/`localhost`.
4. **`e2e/support/global-setup.ts`**: aborta o Playwright se os hosts dos emuladores de Auth e Firestore não forem locais.
5. **`playwright.config.ts`**: o servidor Vite do E2E sobe com `VITE_USE_EMULATORS=true` e configuração Firebase fictícia
   (`demo-bus-booking`), ignorando o seu `.env.local`.

Os testes **não** enfraquecem `firestore.rules`: o emulador carrega o mesmo arquivo que é publicado em produção (`firebase.json`).

## Pré-requisitos

- Node 20+ e `npm install`.
- Java 17+ e `firebase-tools` (já é devDependency; `npx firebase --version` deve funcionar). O primeiro uso baixa os JARs dos
  emuladores, o que exige acesso de rede aos servidores do Google.
- Para E2E: `npm run e2e:install` (baixa o Chromium do Playwright, uma vez).

## Comandos

| Comando | Camada | Precisa de emulador |
|---|---|---|
| `npm run typecheck` | Tipos (`src`, `tests`, `e2e`, configurações do Playwright) | não |
| `npm test` | Unitários e de componentes (Vitest + jsdom) | não |
| `npm run test:rules` | Regras do Firestore, concorrência, cancelamento, recuperação de falhas | sim (Firestore) |
| `npm run e2e:install` e `npm run test:e2e` | Playwright: fluxos do passageiro e do administrador | sim (Auth + Firestore) |
| `npm run test:landing` | Fumaça da jornada 3D no navegador (exige o Chromium do Playwright) | não |
| `npm run build` | Typecheck + build de produção | não |
| `npm run validate` | Todos os anteriores, em sequência | sim |

Desenvolvimento manual: `npm run emulators` (terminal 1) e `npm run seed:emulator` (terminal 2). O E2E **não** usa o seed:
cada teste recria seus próprios dados.

## Isolamento dos dados

- **Regras** (`tests/rules/helpers.ts`): `resetAndSeed()` limpa o Firestore do emulador e recria a base antes de cada teste
  (ônibus `bus-1` de 8 assentos, motorista, viagens `trip-1`/`trip-2` abertas, `trip-cancelled`, `trip-closed`, `trip-past`,
  admin ativo `admin-1` e inativo `ex-admin`).
- **E2E** (`e2e/support/test.ts`): a fixture automática `_fresh` apaga Auth e Firestore do emulador e recria viagens e usuários
  (administrador, usuário comum, administrador desativado) antes de **cada** teste. Workers = 1 porque o emulador é compartilhado.
- Invariantes verificadas ao final dos testes de concorrência (`invariantViolations`/`expectConsistent`), lendo o estado
  **diretamente do Firestore do emulador**, sem passar pela UI nem pelo serviço:
  - toda reserva confirmada possui o documento de ocupação de cada um dos seus assentos;
  - nenhum assento pertence a duas reservas confirmadas;
  - nenhuma ocupação aponta para reserva inexistente, cancelada ou que não inclua aquele assento;
  - reserva cancelada não ocupa assento, tem `cancelledAt`/`cancelledBy` e auditoria `cancel_{id}`;
  - reserva confirmada não tem auditoria de cancelamento.

## Inventário

### 1. Unitários e de componentes (`npm test`, sem emulador)

| Arquivo | O que cobre |
|---|---|
| `tests/unit/attempt.test.ts` | assinatura da tentativa (`reservationSignature`) e formato da chave |
| `tests/unit/bookings.recovery.test.ts` | `createReservation` contra um Firestore **simulado em memória** com falhas injetadas: sem falha; rede antes do commit (`NETWORK`); falha depois do commit (`OUTCOME_UNKNOWN`) com e sem verificação posterior; resposta só do cache não vale como prova; reenvio com a mesma chave; corrida com a mesma chave; corrida com outra pessoa; chave reutilizada com outros assentos |
| `tests/unit/cancelReservation.test.ts` | mensagens de `cancelReservation` em erro de conexão, reserva já cancelada e permissão negada |
| `tests/components/TripSeatsBooking.test.tsx` | tela de assentos: falha de rede (seleção e dados preservados), reenvio com a mesma chave, nova chave quando os dados mudam, duplo envio síncrono (um único `createReservation`), assento tomado, resultado desconhecido mantém a seleção |
| `tests/unit/webgl.test.ts` | `watchContextLoss`: avisa na perda real de contexto e para de ouvir ao ser removido |
| demais arquivos de `tests/unit` e `tests/components` | pré-existentes (layout, seleção, validadores, mapa de assentos, UI) |

Limite: o Firestore simulado **não** valida as regras nem o comportamento real do servidor; ele só prova a lógica do cliente
(classificação de erros, reutilização de chave, mensagens).

### 2. Regras e integração (`npm run test:rules`, emulador do Firestore)

| Arquivo | Cenários |
|---|---|
| `booking.rules.test.ts` | reserva de 1 e N assentos; assento ocupado; duas reservas simultâneas do mesmo assento; falha parcial; viagens indisponíveis; validações; clientes adulterados (assento "fantasma", ocupação sem reserva, sobrescrita); leitura pública sem dados pessoais; cancelamento e reuso; admin desativado |
| `concurrency.rules.test.ts` | mesmo assento (várias rodadas e 8 disputantes); sobreposição A:[1,2] × B:[2,3] e cadeia A/B/C; assentos disjuntos; limite de 6 assentos disputado; mesma chave enviada duas vezes ao mesmo tempo; reserva × cancelamento dos mesmos assentos; reuso após cancelamento; isolamento entre viagens |
| `cancellation.rules.test.ts` | cancelar 1 assento e vários; outra viagem intacta; reuso do assento; reserva já cancelada; não administradores; liberação direta de assento recusada; batch incompleto/inválido/sem auditoria/com identidade falsa recusado por inteiro; sem conexão e nova tentativa; cancelamentos concorrentes de dois administradores |
| `recovery.rules.test.ts` | sem conexão e repetição com a mesma chave; reenvio idempotente; sem chave não duplica; mesma chave com outros assentos; chave de reserva alheia; limitação conhecida do comprovante remontado; chave de reserva já cancelada; chave de formato inválido |
| `authorization.matrix.test.ts` | matriz **anônimo × usuário autenticado × admin ativo × admin desativado** para `adminUsers`, `buses`, `drivers`, `trips`, `occupiedSeats`, `reservations`, `auditLogs`, com leitura, criação, atualização e exclusão (42 células × 4 atores = 168 verificações, positivas e negativas) |
| `security.regression.rules.test.ts` | regressões das correções em `firestore.rules`: reserva "carona" sobre assento ocupado; ocupação alheia não vale como posse; reservas inválidas; 6 assentos aceitos pelas regras; histórico e auditoria imutáveis; admin não forja auditoria nem gerencia admins; privacidade da ocupação pública |

### 3. E2E (`npm run test:e2e`, Auth + Firestore + Chromium)

| Arquivo | Cenários |
|---|---|
| `e2e/passenger.spec.ts` | fluxo completo (viagens → assentos → dados → código) com conferência no banco; assento ocupado bloqueado; assento tomado durante a seleção; limite de 6; dados inválidos; viagens cancelada/fechada/passada; falha de conexão com nova tentativa que gera uma única reserva; duas pessoas (dois contextos de navegador) no mesmo assento |
| `e2e/admin.spec.ts` | login, painel, viagens, localizar e cancelar reserva (status, assentos liberados e auditoria no banco); redirecionamento sem login; usuário comum sem acesso; admin desativado sem acesso |

### 4. Fumaça da landing (`npm run test:landing`, sem emulador)

| Arquivo | Cenários |
|---|---|
| `e2e/landing.spec.ts` | cena 3D carrega sem erros de página; rolar para longe e voltar; movimento reduzido; sem WebGL; celular sem rolagem horizontal |

## Como interpretar falhas

- **Falha em `invariantViolations`**: o estado final do Firestore quebrou uma invariante; é bug de regra ou de serviço, não de teste.
- **Falha só em reservas/cancelamentos de 6 assentos** com erro de limite de chamadas de acesso das regras: o orçamento de
  `get/exists/getAfter/existsAfter` foi excedido (veja `docs/ARCHITECTURE.md`). Não "resolva" enfraquecendo a regra.
- **Testes de "sem conexão"** (`disableNetwork` / `context.setOffline`) dependem de tempo; se ficarem instáveis, rode-os
  isoladamente antes de ajustar qualquer timeout.
- **Dados residuais**: não há; cada teste recria o estado.

## Escopo e limites

- Concorrência no emulador exercita a transação e as regras reais, mas **não** reproduz latência, retentativas nem a escala do
  Firestore de produção.
- Não há teste de carga, de pagamento, de reserva temporária (ela não existe; veja `docs/ARCHITECTURE.md`) nem teste contra
  produção.
- O comprovante exibido após uma repetição idempotente é montado no cliente a partir dos dados enviados; a reserva original não é
  relida (limitação coberta por teste em `recovery.rules.test.ts`).
