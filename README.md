# A Floressência — site real (GitHub + Cloudflare Pages)

Site da A Floressência em **https://afloressencia.com**: catálogo com as 13
peças, preços, tamanhos e stock, seleção com quantidades e encomenda direta
pelo site via Web3Forms para **a.floressencia.oficial@gmail.com** (testada e
rápida). Instagram [@a.floressencia](https://www.instagram.com/a.floressencia)
apenas como link social. Sem mensalidade de plataforma: o custo fixo é o
domínio por ano.

A integração **Stripe Checkout está preparada localmente mas DESLIGADA**
(conta Stripe a aguardar verificação de identidade). Enquanto as flags
estiverem desligadas, o fluxo atual de encomenda não muda nada.

## Estrutura

```
index.html      página única (hero, slides, coleção, história, sobre, atelier)
styles.css      visual: bege quente #f7f1e5, marrom escuro, dourado, Cormorant Garamond + Jost
app.js          catálogo (PRODUCTS), seleção, stock, encomenda Web3Forms
                + cliente Stripe atrás da flag STRIPE_CHECKOUT_ENABLED (false)
assets/         fotos reais das peças (portfólio oficial), logo, favicon, foto do Jose
functions/
  api/checkout.js        POST /api/checkout — cria a Checkout Session (servidor)
  api/stripe-webhook.js  POST /api/stripe-webhook — confirma pagamento, baixa stock e avisa por e-mail
  api/stock.js           GET /api/stock — stock atual (KV ou catálogo)
  _shared/order.js       catálogo do servidor (preços/stock) + validação + parâmetros Stripe
  _shared/webhook.js     verificação de assinatura + e-mail de encomenda paga
  _shared/stock.js       stock automático em KV (baixa/reserva/reposição idempotente)
  _tests/                testes locais com mocks (sem rede, sem chaves reais)
_routes.json    só /api/* invoca Functions; o resto continua estático
```

Pastas com `_` dentro de `functions/` não são rotas nem ficheiros servidos.

## Atualizar peças, preços ou stock

Editar **os dois** sítios, senão o servidor cobra o preço antigo:
1. `PRODUCTS` no início de `app.js` (nome, `size`, `price`, `stock`, `imgs`);
2. `CATALOG` em `functions/_shared/order.js` (`priceCents`, `stock`).

O teste de catálogo compara os dois e falha se divergirem. Stock inicial:
2 por peça, exceto Bandeja Terra Nova (1).

### Stock automático (KV `STOCK_KV`)

Com o binding KV **`STOCK_KV`** criado na Cloudflare (Pages → projeto →
Settings → Bindings → KV namespace, Production; pode ser o mesmo namespace
do `ORDER_EVENTS`, ligado com os dois nomes), o stock passa a viver na chave
**`stock`** do KV (JSON `{ "<id>": quantidade }`) e baixa sozinho:

- `GET /api/stock` devolve `{ stock: { id: qty } }`; o site busca ao carregar
  e peça a 0 aparece "Esgotado" e não é comprável. Sem binding/chave, devolve
  o stock do catálogo (comportamento anterior).
- `POST /api/checkout` valida quantidades contra o stock do KV.
- Webhook: `checkout.session.completed` baixa (pago ou MB WAY pendente =
  reserva); `async_payment_failed` repõe só se houve reserva;
  `async_payment_succeeded` não baixa outra vez. Idempotência por
  `event:<id>` no KV; nunca abaixo de 0. Sem binding, nada disto corre.
- A chave `stock` não precisa de ser criada à mão: a primeira baixa cria-a a
  partir do catálogo. Para corrigir/repor peças (ex.: fez mais 3 Tigelas
  Lisa), editar o JSON da chave `stock` no dashboard KV — o Jose diz os
  números e o James atualiza/publica, ou edita-se direto no KV.
- Limite conhecido: KV é eventualmente consistente; duas compras simultâneas
  da última peça podem ambas passar na validação. Com stock 1–2 e este
  volume é aceitável; se crescer, migrar para D1/Durable Objects.

## Publicar

Repositório GitHub `afloressenciaoficial-hub/afloressencia-site` ligado ao
Cloudflare Pages (branch `main`, framework None, build vazio, output `/`).
Commit/push republica automaticamente. Domínios `afloressencia.com` e
`www.afloressencia.com` já ligados com HTTPS.

## Stripe Checkout — como foi desenhado

- Cliente escolhe peças/quantidades (limite de stock), preenche nome, e-mail,
  telefone opcional, entrega e mensagem, e clica **Pagar com cartão ou
  MB WAY**. O browser envia só ids/quantidades; **preços são recalculados no
  servidor** a partir de `functions/_shared/order.js`.
- `POST /api/checkout` cria a sessão hospedada da Stripe (EUR, locale `pt`,
  `customer_email`, recolha de telefone, morada de envio só se escolher
  envio — países: só PT por agora). **Sem `payment_method_types`**: métodos
  dinâmicos definidos no Dashboard (ativar cartão + MB WAY lá).
- Sucesso volta para `/?pagamento=sucesso`, cancelamento para
  `/?pagamento=cancelado` (seleção e formulário restaurados). A página de
  sucesso é só visual — quem confirma pagamento é o webhook.
- Com Stripe ligado, **não** se envia e-mail de encomenda antes do pagamento
  (evita encomendas por pagar). O webhook avisa o Jose por e-mail via
  Web3Forms: "Pagamento confirmado" (preparar), "a aguardar pagamento
  (MB WAY)" (não preparar ainda) ou "Pagamento falhou". Eventos:
  `checkout.session.completed`, `checkout.session.async_payment_succeeded`,
  `checkout.session.async_payment_failed`. Não ouvir
  `payment_intent.succeeded` ao mesmo tempo — duplicaria a encomenda.
- Assinatura do webhook verificada (HMAC + tolerância de 5 min). Se existir
  binding KV `ORDER_EVENTS`, cada evento só gera um e-mail; sem KV, uma
  repetição do webhook pode repetir o e-mail (o id do evento vai no corpo).
- Sessão expira em 1 hora. Com `STOCK_KV`, o checkout concluído reserva/baixa
  o stock (ver "Stock automático" acima); a janela de corrida entre duas
  compras simultâneas da última peça continua a existir (KV eventualmente
  consistente) — nesse caso contactar/reembolsar manualmente. Portes não
  estão incluídos no total (a combinar depois, se for envio).

### Trava dupla (desligado por omissão)

1. Cliente: `STRIPE_CHECKOUT_ENABLED = false` em `app.js`;
2. Servidor: variável `STRIPE_CHECKOUT_ENABLED` na Cloudflare (só `"true"`
   liga; sem ela, `/api/checkout` responde 503).

### Variáveis e secrets na Cloudflare (nunca no GitHub nem no chat)

Pages → projeto → **Settings → Variables and Secrets** (Production):

| Nome | Tipo | Valor |
|---|---|---|
| `STRIPE_SECRET_KEY` | Secret (Encrypt) | chave secreta da Stripe |
| `STRIPE_WEBHOOK_SECRET` | Secret (Encrypt) | segredo do endpoint webhook |
| `WEB3FORMS_ACCESS_KEY` | Secret (Encrypt) | access key do formulário Web3Forms |
| `STRIPE_CHECKOUT_ENABLED` | Variável | `false` até ao momento de ligar |
| `SITE_ORIGIN` | Variável | `https://afloressencia.com` |
| `ALLOWED_ORIGINS` | Variável (opcional) | origens extra separadas por vírgula (ex.: preview) |
| `ORDER_EVENTS` | Binding KV (opcional) | namespace KV para idempotência do e-mail do webhook |
| `STOCK_KV` | Binding KV | namespace KV do stock automático (chave `stock`); sem ele, stock = catálogo |

### Passos pós-aprovação da conta Stripe (por esta ordem)

1. Confirmar no Dashboard que a verificação de identidade foi aceite e os
   pagamentos/repasses estão desbloqueados.
2. Dashboard → **Settings → Payments**: ativar **cartão** e **MB WAY**
   (métodos dinâmicos). Confirmar moeda EUR.
3. Publicar este código com as flags **desligadas** (site continua igual).
4. Dashboard → **Developers → Webhooks**: criar endpoint
   `https://afloressencia.com/api/stripe-webhook` com os 3 eventos acima.
5. Guardar os secrets/variáveis da tabela na Cloudflare (Production).
   Opcional: criar namespace KV e binding `ORDER_EVENTS`.
6. Testar primeiro em **modo de teste** da Stripe (chaves `sk_test_…` e
   webhook de teste em ambiente Preview, cartão de teste da Stripe) sem
   dinheiro real.
7. Ligar: `STRIPE_CHECKOUT_ENABLED=true` na Cloudflare **e**
   `STRIPE_CHECKOUT_ENABLED = true` em `app.js` + publicar.
8. Teste real pequeno **só com aprovação do Jose** (ex.: peça mais barata ou
   valor simbólico acordado), confirmar e-mail de pagamento, e decidir
   reembolso do teste (a taxa da Stripe pode não ser devolvida).
9. Atualizar stock manualmente após vendas; rever textos "portes a
   combinar" quando houver tabela de portes.

## Testes locais

```
node --check app.js
node --test "functions/_tests/*.test.mjs"
```

22 testes com mocks (sem rede/chaves reais): catálogo servidor = `app.js`,
validação de stock/preços, parâmetros Checkout, flag desligada (503),
origem rejeitada, assinatura do webhook, classificação cartão/MB WAY,
e-mail único com KV, retry quando o e-mail falha, e stock automático
(baixa, reserva MB WAY, reposição em falha, idempotência por evento,
checkout contra KV, fallback sem KV).

## Limitações atuais (decisões futuras)

- Pagamento direto ainda desligado (ver passos acima); hoje a encomenda vai
  por Web3Forms e o pagamento é combinado após confirmação.
- Stock automático depende do binding `STOCK_KV` existir na Cloudflare;
  sem ele volta ao stock fixo do catálogo. Corrida simultânea pela última
  peça continua possível (KV eventualmente consistente).
- Portes fora do total; morada de envio só PT. Definir portes, ilhas e
  internacional antes de promover envios pagos online.
- Sem área de cliente nem faturas automáticas.
- O e-mail do webhook sai do servidor via Web3Forms; confirmar no teste em
  modo de teste que o Web3Forms aceita pedidos server-side desta conta. Se
  bloquear, alternativa simples: fornecedor de e-mail transacional (ex.:
  Resend) só para este aviso, mantendo o resto igual.

## Efeitos de Natal 2026 (temporários, removíveis)

Neve suave dourada/branca (canvas, pausa com a aba oculta, desligada com
`prefers-reduced-motion`), guirlanda fotográfica sob a nav
(`assets/guirlanda-natal.jpg`, recortada da imagem do story: pinheiros,
pinhas, bagas vermelhas e bolas douradas, com máscara CSS a fundir no
bege), banner “Encomendas de Natal até 17 de dezembro”
depois do hero e acentos dourados/vermelho profundo/roxo. Não altera catálogo, preços, stock, encomenda Web3Forms nem
a flag Stripe (continua desligada).

Para remover depois do Natal:

1. `index.html`: tirar `class="natal"` do `<body>`, apagar
   `<canvas id="snow">`, `<div class="xmas-garland">` e
   `<section class="xmas-banner">`, e apagar
   `assets/guirlanda-natal.jpg`;
2. `styles.css`: apagar o bloco final “NATAL 2026 (removível)”;
3. `app.js`: apagar o bloco final `natalSnow`;
4. Atualizar o cache-busting (`?v=…`) de `styles.css`/`app.js` e publicar.
