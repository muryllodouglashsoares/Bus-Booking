# Criando o primeiro administrador (processo seguro, fora da interface pública)

O app não tem cadastro de administradores e as regras proíbem escrever em `adminUsers`. Faça pelo Console do Firebase:

1. **Authentication > Users > Add user**: informe e-mail e uma senha forte. Copie o **User UID**.
2. **Firestore Database > Start collection** `adminUsers` > Document ID = **o UID copiado** > campos:
   - `name` (string): nome do administrador
   - `active` (boolean): `true`
3. Acesse `https://SEU-SITE/admin` e entre com o e-mail e a senha.

Para revogar o acesso: defina `active = false` (ou apague o documento) e desative o usuário em Authentication.
Não é necessária nenhuma chave de conta de serviço. Nunca coloque credenciais administrativas no frontend ou no repositório.
