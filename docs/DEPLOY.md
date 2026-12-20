# Deploy

## 1. Firebase (plano Spark)

1. Crie o projeto, registre um app Web e copie a configuração para as variáveis `VITE_FIREBASE_*`.
2. Ative **Firestore** (modo produção, região escolhida — não pode ser alterada depois) e **Authentication > E-mail/senha**.
3. Em **Authentication > Settings > Authorized domains** adicione o domínio do Cloudflare Pages (`SEU-PROJETO.pages.dev`) e seu domínio próprio.
4. Instale a CLI e publique regras e índices:
   ```bash
   npm i -g firebase-tools && firebase login
   cp .firebaserc.example .firebaserc   # edite com o ID do projeto
   npm run deploy:firebase
   ```
   Rode `npm run test:rules` antes de publicar regras (usa só o emulador).
   Aguarde o índice composto de `trips` ficar **Ativado** (Console > Firestore > Índices) antes de usar a consulta pública.
5. Crie o primeiro admin: `docs/ADMIN_BOOTSTRAP.md` (inclui ativar o provedor E-mail/senha).
6. (Recomendado) Ative o **App Check** com reCAPTCHA e, depois, "Impor" para Firestore. É uma ação no Console (e exige integrar o provedor ao app): as regras limitam *o que* pode ser gravado, mas não impedem automação abusiva do próprio fluxo público de reservas. Para limites e cotas do plano Spark, consulte a documentação oficial do Firebase.

## 2. Cloudflare Pages

- Conecte o repositório. Build command: `npm run build` · Output: `dist` · Node 20+.
- Variáveis (Production e Preview): `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_APP_ID`, e opcionalmente `VITE_COMPANY_NAME`, `VITE_COMPANY_PHONE`, `VITE_COMPANY_EMAIL`.
  **Não** defina `VITE_USE_EMULATORS`.
- As variáveis `VITE_*` são embutidas **no build**: depois de criá-las ou alterá-las, faça um novo deploy. Sem elas o login mostra erro de configuração.
- Rotas SPA: sem `404.html` na raiz, o Pages já serve `index.html` para qualquer rota (não crie regra `/* /index.html 200`).
- O deploy do Cloudflare **não** publica regras do Firestore: rode `npm run deploy:firebase` sempre que `firestore.rules` mudar.
