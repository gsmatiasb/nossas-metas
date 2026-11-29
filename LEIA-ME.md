# Nossas Metas: como colocar no ar

App de metas semanais e mensais para duas pessoas. Ele fica hospedado de graça no **GitHub Pages** e guarda os dados no **Firebase** (login e banco, no plano gratuito Spark, sem cartão). No iPhone, vocês instalam pelo Safari, como um app.

São cerca de 20 minutos, feitos uma vez só.

---

## 1. Criar o projeto no Firebase

1. Abra [console.firebase.google.com](https://console.firebase.google.com) e clique em **Criar um projeto**.
2. Dê um nome, por exemplo `nossas-metas`. Pode **desativar o Google Analytics**, porque o app não usa.
3. Confira que o projeto está no plano **Spark (sem custo)**. Não ative o plano Blaze.

## 2. Criar as duas contas

1. No menu da esquerda: **Criação → Authentication → Vamos começar**.
2. Em **Método de login**, ative **E-mail/senha** e salve.
3. Na aba **Usuários**, clique em **Adicionar usuário** duas vezes: uma com o seu e-mail e senha, outra com o e-mail e a senha dela.
4. Em **Configurações → Ações do usuário**, **desmarque "Ativar criação (inscrição)"** e salve. Assim ninguém mais consegue criar conta.

## 3. Criar o banco de dados e colar as regras

1. No menu: **Criação → Firestore Database → Criar banco de dados**.
2. Local: **southamerica-east1 (São Paulo)**.
3. Escolha **Iniciar no modo de produção**. Não use o modo de teste.
4. Abra a aba **Regras**, apague o que estiver lá e cole o conteúdo do arquivo `firestore.rules`.
5. **Troque os dois e-mails de exemplo** (`EMAIL_DELE@exemplo.com` e `EMAIL_DELA@exemplo.com`) pelos e-mails das contas do passo 2.
6. Clique em **Publicar**.

> Faça essa troca de e-mails só no console do Firebase. No GitHub, o arquivo `firestore.rules` pode continuar com os e-mails de exemplo.

## 4. Pegar a configuração do app

1. Clique na engrenagem ⚙️ → **Configurações do projeto**.
2. Em **Seus apps**, clique no ícone **`</>`** (Web).
3. Apelido: `Nossas Metas`. **Não** marque o Firebase Hosting. Clique em **Registrar app**.
4. Vai aparecer um bloco `const firebaseConfig = { ... }`. Copie os valores para o arquivo **`firebase-config.js`**, no lugar de cada `COLE_AQUI`.

Esses valores podem ficar públicos: o que protege os dados são as regras do passo 3.

## 5. (Opcional) Testar no computador

Na pasta do projeto, rode:

```
python -m http.server 8000
```

e abra `http://localhost:8000`. Abrir o `index.html` com dois cliques não funciona, porque ele precisa ser servido por um endereço.

## 6. Publicar no GitHub Pages

1. Crie uma conta em [github.com](https://github.com), se ainda não tiver.
2. Clique em **New repository**, dê um nome (por exemplo `metas`) e deixe **Public**. O Pages gratuito exige repositório público, e as fotos e os dados não vão para lá.
3. No repositório, use **Add file → Upload files** e envie **só estes arquivos**:
   - `index.html`, `style.css`, `app.js`, `firebase-config.js`
   - `manifest.webmanifest`, `sw.js`
   - a pasta `icons/` com os 3 PNGs
   - `firestore.rules` (com os e-mails de exemplo), `LEIA-ME.md` e `.gitignore`

   **Não envie** a pasta `fotos/`, nem `prototipo.html` ou `dezembro.html`.
4. Clique em **Commit changes**.
5. Vá em **Settings → Pages**. Em **Source**, escolha **Deploy from a branch**, depois a branch **main** e a pasta **/ (root)**, e salve.
6. Em 1 ou 2 minutos aparece o link, algo como `https://seuusuario.github.io/metas/`.

Se você usa git no terminal, o `.gitignore` já deixa as fotos e os protótipos de fora:

```
git init
git add .
git commit -m "Nossas Metas"
git branch -M main
git remote add origin https://github.com/SEUUSUARIO/metas.git
git push -u origin main
```

## 7. Liberar o endereço no Firebase

Em **Authentication → Configurações → Domínios autorizados**, clique em **Adicionar domínio** e coloque `seuusuario.github.io`.

## 8. Instalar no iPhone (cada um no seu)

1. Abra o link no **Safari**. Precisa ser o Safari, não o Chrome.
2. Toque em **Compartilhar** (o quadrado com a seta) e depois em **Adicionar à Tela de Início**.
3. Abra pelo ícone novo. Ele abre em tela cheia, como um app.
4. Entre com o seu e-mail e a sua senha.
5. No primeiro acesso, o app pede **seu nome**, **sua cor** (azul ou rosa; a escolhida por um fica bloqueada para o outro) e **sua foto**.

## 9. Colocar as fotos de decoração

Em **Análise → Fotos do app**, escolha uma foto para cada espaço. Basta um de vocês fazer isso.

| Espaço | Foto sugerida |
|---|---|
| Polaroid (topo da página Metas) | a da meia maratona, com as medalhas |
| Selo (ao lado de "metas do mês") | a segunda foto da academia |
| Recorte (fim da página Metas) | a primeira foto da academia |
| Foto da análise (topo da Análise) | a selfie de vocês |

As fotos são reduzidas antes de ir para o banco e só aparecem para quem fez login. Os enquadramentos foram ajustados para essas fotos; com outra foto, o recorte pode ficar diferente.

---

## Como usar

- **Metas:** cada um cria as **suas** metas e as **do casal**. As metas do outro aparecem, mas só para ver.
- Toque no **+** do cartão para registrar quanto fez, em qual dia e o que foi feito. Toque no cartão para ver tudo, editar ou excluir.
- Nas metas do casal, os dois registram, e cada registro mostra quem fez.
- As setinhas **‹ ›** ao lado do mês trocam de mês. Assim dá para criar as metas de dezembro antes do dia 1.
- Fechar todas as metas da semana abre uma comemoração.
- Sem internet, o app continua funcionando e sincroniza quando a conexão voltar.

## Atualizar o app depois

Edite os arquivos e envie de novo para o GitHub (Upload files, substituindo os antigos). Os iPhones pegam a versão nova na próxima vez que o app for aberto com internet.

## Limites do plano gratuito

Para duas pessoas, o uso fica muito abaixo dos limites (por exemplo, 50 mil leituras e 20 mil gravações por dia no Firestore). Sem cartão cadastrado, não existe cobrança.
