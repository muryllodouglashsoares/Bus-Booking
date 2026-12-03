# Criando o primeiro administrador (processo seguro, fora da interface pública)

O app não tem cadastro de administradores e as regras do Firestore proíbem escrever em `adminUsers`. A conta é criada
**somente pelo Console do Firebase**. Nenhuma senha ou chave fica no código ou no Firestore.

## Pré-requisito (uma única vez)

No Console: **Authentication > Sign-in method > E-mail/senha > Ativar**. Sem isso o login falha com a mensagem
"O login por e-mail e senha não está ativado no Firebase".

## Passo a passo

1. **Authentication > Users > Add user**: informe seu e-mail e uma senha forte. Copie o **User UID** da linha criada.
2. **Firestore Database > Start collection** com o ID `adminUsers` (se a coleção já existir, use **Add document**).
3. Em **Document ID**, cole **exatamente o UID copiado** (não use "Auto-ID").
4. Adicione os campos:
   - `name` — tipo **string** — seu nome
   - `active` — tipo **boolean** — `true` (precisa ser boolean; o texto `"true"` não funciona)
5. Salve. Acesse `https://SEU-SITE/admin/login` (ou use **Acesso administrativo** no rodapé do site) e entre.

## Se o login não funcionar

| Mensagem na tela | Causa provável |
|---|---|
| E-mail ou senha incorretos. | Credenciais erradas, ou usuário não existe em Authentication. |
| O acesso de ... ao painel não está autorizado. | Falta o documento `adminUsers/{UID}`, o ID não é o UID exato, ou `active` não é boolean `true`. |
| Não foi possível verificar suas permissões agora. | Falha de rede/serviço ao ler `adminUsers`; use **Tentar novamente**. Se persistir, confirme que as regras foram publicadas (`npm run deploy:firebase`). |
| O login por e-mail e senha não está ativado... | Ative o provedor E-mail/senha (pré-requisito acima). |
| A configuração do Firebase está incorreta... | Variáveis `VITE_FIREBASE_*` ausentes ou erradas no build (veja `docs/DEPLOY.md`). |

## Revogar o acesso

Defina `active = false` (ou apague o documento) e desative o usuário em Authentication. O acesso aos dados é barrado
pelas regras do Firestore imediatamente, mesmo que o painel ainda esteja aberto em algum navegador.
