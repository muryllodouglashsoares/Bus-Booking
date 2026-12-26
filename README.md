# Rota Certa — reserva de assentos em ônibus

Escolha a viagem, marque o assento no mapa e reserve em poucos passos, sem cadastro.

**[Ver o site no ar](https://bus-booking-4d3.pages.dev)**

**React · TypeScript · Vite · Tailwind CSS 4 · Three.js · Firebase · Cloudflare Pages**

![Página inicial com o ônibus em 3D na cidade](docs/screenshots/hero.png)

Ao rolar a página inicial, o visitante embarca e percorre o interior do ônibus.

![Interior do ônibus em 3D, com passageiros](docs/screenshots/interior_onibus.png)

## Como funciona

### 1. Escolha a viagem

Busca por origem, destino e data.

![Lista de viagens programadas](docs/screenshots/viagens.png)

### 2. Reserve o assento

Até 6 assentos por reserva, com resumo antes de confirmar.

![Mapa de assentos e formulário de reserva](docs/screenshots/reserva.png)

### 3. Guarde o comprovante

A confirmação gera um código de reserva. Não há pagamento online nesta versão.

![Comprovante com o código da reserva](docs/screenshots/comprovante_reserva.png)

## Painel administrativo

Gestão de viagens, ônibus, motoristas e reservas, com acompanhamento da ocupação.

![Painel com indicadores, próxima partida e viagens recentes](docs/screenshots/dashboard_administrativo.png)

## Destaques técnicos

- **Sem assento duplicado:** transações do Firestore e regras de segurança garantem um único vencedor por assento.
- **Sem backend próprio:** funciona no plano gratuito (Spark), sem Cloud Functions.
- **Falhas de rede:** repetir o envio não duplica a reserva.
- **Testes:** unitários, de componentes, de regras do Firestore e E2E com Playwright.

## Rodando localmente

Requer Node 20+ e Java 17+. Usa apenas os emuladores, sem tocar em produção.

```bash
npm install
cp .env.example .env.local
```

No `.env.local`, defina `VITE_USE_EMULATORS=true` e `VITE_FIREBASE_PROJECT_ID=demo-bus-booking`. As demais variáveis `VITE_FIREBASE_*` aceitam valores fictícios.

```bash
npm run emulators      # terminal 1
npm run seed:emulator  # terminal 2: dados de desenvolvimento
npm run dev            # terminal 3: http://localhost:5173
```

Painel em `/admin/login` com `admin@example.com` / `admin123` (somente no emulador).

## Documentação

- [Arquitetura e limitações](docs/ARCHITECTURE.md)
- [Testes](docs/TESTING.md)
- [Primeiro administrador](docs/ADMIN_BOOTSTRAP.md)
- [Deploy](docs/DEPLOY.md)

## Licença

[MIT](LICENSE)
