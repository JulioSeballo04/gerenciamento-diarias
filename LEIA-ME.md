# Caderno de Ganhos: como colocar no ar

App (PWA) para registrar diárias e atendimentos de manicure: dia, local ou cliente, valor, saldo do mês e saldo do ano.
O acesso é por usuário e senha (a conta é criada no Firebase), e os dados ficam salvos na nuvem do Firebase.
Ele também funciona sem internet: o que for registrado offline sobe sozinho quando a conexão voltar.

Tudo isso cabe no plano gratuito do Firebase (Spark). Não precisa de cartão de crédito.

## O que tem em cada arquivo

```
caderno-de-ganhos/
├── public/                  ← o app (é esta pasta que vai para a internet)
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   ├── firebase-config.js   ← você cola aqui a configuração do seu Firebase
│   ├── manifest.webmanifest ← nome, cores e ícones do app instalado
│   ├── sw.js                ← faz o app abrir sem internet
│   └── icons/
├── firestore.rules          ← regras de segurança: cada pessoa só vê os próprios dados
└── firebase.json            ← configuração de hospedagem do Firebase
```

Enquanto `firebase-config.js` não for preenchido, o app abre em **modo de demonstração**
e salva tudo só no aparelho. Esse modo serve para testar antes de configurar.

---

## Passo 1: criar o projeto no Firebase (uns 10 minutos)

1. Acesse **https://console.firebase.google.com** e entre com uma conta Google.
2. Clique em **Criar um projeto** (ou "Adicionar projeto"). Dê um nome, por exemplo `caderno-de-ganhos`.
   O Google Analytics pode ficar **desativado**.
3. **Ativar o login com e-mail e senha:**
   no menu à esquerda, **Criação → Authentication → Vamos começar**.
   Na aba *Método de login*, escolha **E-mail/senha**, ative a primeira chave e clique em **Salvar**.
4. **Criar o banco de dados:**
   menu **Criação → Firestore Database → Criar banco de dados**.
   - Local: **southamerica-east1 (São Paulo)**
   - Escolha **Iniciar no modo de produção**
5. **Colar as regras de segurança:**
   ainda no Firestore, abra a aba **Regras**. Apague o que estiver lá, cole todo o conteúdo do arquivo
   `firestore.rules` e clique em **Publicar**.
6. **Pegar a configuração do app:**
   clique na engrenagem ⚙️ → **Configurações do projeto**. Desça até *Seus apps* e clique no ícone **`</>`** (Web).
   Dê um apelido, por exemplo "Caderno", e clique em **Registrar app**.
   Vai aparecer um trecho com `const firebaseConfig = { apiKey: "...", ... }`.
7. Abra `public/firebase-config.js` e troque os campos pelos valores que apareceram:

   ```js
   export const firebaseConfig = {
     apiKey: "AIza...",
     authDomain: "caderno-de-ganhos.firebaseapp.com",
     projectId: "caderno-de-ganhos",
     storageBucket: "caderno-de-ganhos.appspot.com",
     messagingSenderId: "123456789",
     appId: "1:123456789:web:abc123"
   };
   ```

   Esses valores não são secretos: eles identificam o projeto. Quem protege os dados são as regras do passo 5.

---

## Passo 2: colocar o app na internet

O app precisa de um endereço **https**, senão não dá para instalar no celular. Escolha uma das opções.

### Opção A: Firebase Hosting (mesmo lugar do banco de dados)

Precisa do Node.js instalado no computador (https://nodejs.org). No terminal, dentro da pasta `caderno-de-ganhos`:

```bash
npm install -g firebase-tools
```

```bash
firebase login
```

```bash
firebase use --add
```

(escolha o projeto que você criou e dê o apelido `default`)

```bash
firebase deploy
```

No final aparece o endereço do app, algo como **https://caderno-de-ganhos.web.app**.
O comando também publica as regras do `firestore.rules`.

### Opção B: Netlify Drop (sem terminal, só arrastar)

1. Acesse **https://app.netlify.com/drop** e crie uma conta gratuita.
2. Arraste a pasta **`public`** para a página. Em segundos aparece um endereço como `https://nome-aleatorio.netlify.app`.
   Dá para trocar o nome em *Site configuration → Change site name*.
3. **Importante:** autorize esse endereço no Firebase, senão o login não funciona.
   No Firebase, vá em **Authentication → Configurações → Domínios autorizados → Adicionar domínio**
   e cole o endereço sem o `https://`, por exemplo `caderno-da-maria.netlify.app`.

---

## Passo 3: instalar no celular da sua mãe

Abra o endereço do app no celular dela.

- **Android (Chrome):** aparece no app o botão **"Instalar o app no celular"**. Se não aparecer,
  toque no menu **⋮** e depois em **Instalar app** (ou "Adicionar à tela inicial").
- **iPhone (Safari):** toque em **Compartilhar** (o quadrado com a seta para cima) e depois em
  **Adicionar à Tela de Início**. O app mostra essa dica sozinho no iPhone.

Pronto: o ícone fica na tela inicial e o app abre em tela cheia.

---

## Passo 4: criar a conta da Silvana (só pelo Firebase)

O app não tem a opção "Criar conta": a única conta é criada por você no console do Firebase.

1. No Firebase, vá em **Authentication → Usuários → Adicionar usuário**.
2. Preencha:
   - **E-mail:** `silvana.seballo@usuarios.caderno.example`
   - **Senha:** a senha combinada (mínimo 6 caracteres)
3. Clique em **Adicionar usuário**.

No app, ela entra digitando só **`silvana.seballo`** e a senha. O app completa o resto sozinho.
O endereço `@usuarios.caderno.example` é interno: o domínio `.example` é reservado e nunca recebe e-mail.
Na primeira vez, o app mostra "Olá, Silvana". Dá para mudar o nome em **Meu perfil** (o botão redondo no topo).

### Impedir que outras pessoas criem conta

Mesmo sem o botão no app, o Firebase aceita cadastros por fora se isso estiver ligado. Para bloquear:
**Authentication → Configurações → Ações do usuário** → desmarque **Ativar criação (inscrição)** → **Salvar**.

(Mesmo que alguém conseguisse criar uma conta, as regras do Firestore só deixam cada conta ver os próprios dados.)

### Trocar a senha

- **Ela sabe a senha atual:** no app, toque no botão redondo do topo → **Meu perfil** → **Trocar senha**.
- **Ela esqueceu a senha:** em **Authentication → Usuários**, apague a conta `silvana.seballo@usuarios.caderno.example`
  e crie de novo com o mesmo e-mail e uma senha nova. **Os registros não se perdem**, porque ficam guardados pelo
  nome de usuário (`contas/silvana.seballo`), e não pelo ID interno da conta.
  (O "Redefinir senha" do console não serve, porque ele envia um e-mail, e esse endereço interno não recebe e-mail.)

---

## Atualizar o app depois

Sempre que mudar algum arquivo dentro de `public/`, abra `public/sw.js` e aumente a versão na primeira linha
(por exemplo, de `caderno-v1` para `caderno-v2`). Depois publique de novo (`firebase deploy`,
ou arraste a pasta de novo no Netlify). Assim os celulares baixam a versão nova.

## Onde ficam os dados no Firebase

`contas/{usuário}` guarda o perfil (nome).
`contas/{usuário}/atendimentos/{id}` guarda cada trabalho, com os campos
`data` (AAAA-MM-DD), `tipo` (`faxina` ou `manicure`), `local`, `valor` (em centavos: R$ 150,00 vira `15000`),
`pago` (sim ou não) e `obs`.
Dá para ver tudo no console do Firebase, em *Firestore Database → Dados*.
