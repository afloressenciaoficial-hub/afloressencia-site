# A Floressência — site real (GitHub + Cloudflare Pages)

Site estático da A Floressência: catálogo com as 13 peças, preços, tamanhos e stock,
seleção com quantidades e encomenda por e-mail já preenchido para
**a.floressencia.oficial@gmail.com** (o cliente só toca em enviar). Instagram
[@a.floressencia](https://www.instagram.com/a.floressencia) apenas como link social.
Sem servidor, sem mensalidade de plataforma: o custo fixo é o domínio por ano.

## Estrutura

```
index.html      página única (hero, coleção, atelier, como encomendar)
styles.css      visual: bege quente #f7f1e5, marrom escuro, dourado, Cormorant Garamond + Jost
app.js          catálogo (PRODUCTS), seleção, limites de stock e encomenda por e-mail
assets/         20 fotos reais das peças, extraídas do portfólio oficial
```

## Atualizar peças, preços ou stock

Edite a lista `PRODUCTS` no início de `app.js` (nome, `size`, `price`, `stock`,
`imgs`) e faça commit. A Cloudflare republica automaticamente.
Stock atual: 2 por peça, exceto Bandeja Terra Nova (1).

## Publicar (uma vez)

### 1. GitHub
1. Criar um repositório novo (ex.: `afloressencia-site`), público ou privado.
2. Enviar estes ficheiros para o repositório (upload pela web ou `git push`):
   `index.html`, `styles.css`, `app.js`, `README.md` e a pasta `assets/`.

### 2. Cloudflare Pages
1. Na Cloudflare: **Workers & Pages → Create → Pages → Connect to Git**.
2. Ligar a conta GitHub e escolher o repositório `afloressencia-site`.
3. Definições de build: **Framework preset: None**, build command vazio,
   output directory: `/` (raiz).
4. **Save and Deploy**. Fica disponível em `afloressencia-site.pages.dev`.

### 3. Domínio próprio
1. Registar o domínio (sugestão: `afloressencia.pt`) — na Cloudflare Registrar
   ou noutro registrar; o registo/pagamento é feito pelo Jose.
2. No projeto Pages: **Custom domains → Set up a custom domain** e indicar o domínio.
3. Se o domínio estiver noutro registrar, apontar os nameservers para a Cloudflare
   (ela mostra quais) ou criar o registo DNS indicado.
4. Esperar a ativação do certificado HTTPS (automático) e testar o site no domínio.

### 4. Depois de publicar
- Colocar o link do domínio na bio do Instagram @a.floressencia.
- Fazer uma encomenda de teste e confirmar que o e-mail chega a a.floressencia.oficial@gmail.com.

## Limitações atuais (decisões futuras)
- Sem pagamento no site: pagamento e portes são combinados após a encomenda
  (ex.: MB WAY/transferência). Checkout com cartão/MB WAY pode ser ligado depois
  (ex.: Stripe Payment Links) sem refazer o site.
- Stock é manual (editado em `app.js`); não baixa sozinho após uma venda.
- A encomenda abre a aplicação de e-mail do cliente já preenchida; quem não tiver
  e-mail configurado no telemóvel pode falar pelo Instagram.
