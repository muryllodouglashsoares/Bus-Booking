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

## Scripts

| Comando | O que faz |
|---|---|
| `npm run typecheck` | Verificação de tipos |
| `npm test` | Testes unitários e de componentes (layout, seleção, validações, mapa de assentos) |
| `npm run test:rules` | Testes de integração no emulador: reservas, concorrência, falha parcial, cancelamento, acesso não autorizado |
| `npm run build` | Build de produção (`dist/`) |
| `npm run deploy:firebase` | Publica regras e índices do Firestore |

## Documentação

- `docs/ARCHITECTURE.md` — modelo de dados, garantias de consistência, limites do plano gratuito.
- `docs/ADMIN_BOOTSTRAP.md` — criação segura do primeiro administrador.
- `docs/DEPLOY.md` — Firebase e Cloudflare Pages passo a passo.
