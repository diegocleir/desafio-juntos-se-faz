# Empório Juntos — loja com checkout PIX (desafio técnico)

Aplicação web completa que simula uma loja artesanal com fluxo de checkout e
pagamento via **PIX no ambiente de staging do gateway Juntos Se Faz**.

Catálogo de produtos → checkout com validação → cobrança PIX com QR Code e
código copia-e-cola → acompanhamento do pedido com máquina de estados.

> Ambiente de testes: nenhum PIX é cobrado de verdade. O staging do gateway
> simula as operações ("sem persistência"), então **o estado oficial do pedido
> mora no nosso PostgreSQL** e as mudanças vêm das ações de simulação
> (`approve`/`decline`/`cancel`/`refund`) ou do `status` forçado na criação.

## Stack

Node.js 22 · Express 5 · EJS (server-rendered, sem framework de frontend) ·
PostgreSQL 17 · Docker/Docker Compose · testes com `node:test` + supertest.

A stack segue exatamente a pedida na vaga (Node, Express, EJS, PostgreSQL,
Docker). O frontend é vanilla (HTML5, CSS3, JS) de propósito: mostra domínio
de CSS — responsivo, acessível, com `prefers-reduced-motion` e foco visível —
sem framework pesando no caminho.

## Subindo com Docker (recomendado)

```bash
cp .env.example .env   # edite se quiser apontar para o gateway real
docker compose up --build
```

A loja abre em <http://localhost:3000>.

Sem `GATEWAY_TOKEN`, a aplicação roda com um **gateway mock em memória**
(mesma interface do gateway real) — dá para testar o fluxo inteiro sem conta.
Para integrar com o staging real da Juntos Se Faz:

1. Crie uma conta em <https://www.juntosefaz.com.br/gateway> e gere o token de staging.
2. Preencha `GATEWAY_TOKEN` no `.env` (e, se quiser ser explícito, `GATEWAY_MODO=real`).
3. Suba de novo: `docker compose up --build -d`.

### Rodando localmente, sem Docker para a app

```bash
docker compose up -d db                      # só o PostgreSQL
cp .env.example .env
npm ci
npm run migrate                              # ou suba pela app: ela migra no boot
npm run dev                                  # http://localhost:3000 (com --watch)
```

Requer Node.js >= 22.

## Variáveis de ambiente

| Variável | Obrigatória? | Default | Para que serve |
|---|---|---|---|
| `PORT` | não | `3000` | Porta HTTP da aplicação |
| `NODE_ENV` | não | `development` | Ambiente (`production` em Docker) |
| `DATABASE_URL` | sim | — | Conexão PostgreSQL |
| `GATEWAY_BASE_URL` | não | staging JSF | Base da API do gateway |
| `GATEWAY_TOKEN` | no modo `real` | — | Bearer token de staging |
| `GATEWAY_MODO` | não | `real` se houver token, senão `mock` | `mock` = gateway em memória |
| `SIMULACAO_ATIVA` | não | `true` | Exibe botões/endpoint de simulação. **Desligue em produção.** |
| `LIMITE_API` | não | `60` | Rate limit da API (req/min por IP) |

Credenciais vivem apenas em variáveis de ambiente; `.env` está no `.gitignore`
e o `.env.example` documenta cada uma.

## Arquitetura

```
navegador ──► Express (routes: páginas EJS + API REST)
                     │ validação de envelope, rate limit, helmet
                     ▼
              ServicoPedidos ── regras de negócio, máquina de estados,
                     │          validação de CPF, orquestração
        ┌────────────┴─────────────┐
        ▼                          ▼
  Repositórios (pg)          Gateway (interface única)
  PostgreSQL 17              ├─ ClienteGatewayJuntos (staging real, fetch)
                             └─ GatewayMock (memória, desenvolvimento)
```

Decisões que merecem nota:

- **Camadas com injeção de dependência** — os testes de unidade e integração
  sobem o serviço e a API com repositórios e gateway falsos, sem banco nem rede.
- **O preço nunca vem do cliente** — o total do pedido é calculado a partir do
  catálogo persistido; nome e preço ficam congelados nos itens do pedido.
- **Máquina de estados explícita** (`src/dominio/status.js`): `pendente →
  aprovado | recusado | cancelado`, `aprovado → estornado`. Transição inválida
  é recusada *antes* de qualquer chamada ao gateway.
- **Código público não sequencial** (`uuid`) — pedidos não são enumeráveis por
  tentativa e erro.
- **Dinheiro em centavos (inteiros)**; a conversão para reais acontece só na
  borda do gateway e na apresentação, sem erro de ponto flutuante.
- **Migrações SQL próprias** com lock (`pg_advisory_lock`), aplicadas no boot.

## Fluxo do checkout

1. Catálogo lista produtos (`GET /`, `GET /api/produtos`).
2. Checkout (`GET /checkout?produto=ID`): formulário validado no cliente
   (HTML5 + JS) *e* no servidor; quantidade atualiza o total na hora.
3. Envio: `checkout.js` chama `POST /api/pedidos`; sem JavaScript, o mesmo
   formulário faz `POST /checkout` (server-rendered). Em ambos, o pedido é
   criado e a cobrança PIX é gerada no gateway.
4. Acompanhamento (`GET /pedidos/:codigo`): QR Code (gerado server-side) +
   código copia-e-cola, status com atualização por polling enquanto pendente.
5. Em sandbox, os botões de simulação disparam as ações do gateway e o status
   muda na hora (também dá para forçar `simular: "aprovado" | "recusado"` na
   criação do pedido).

```
pendente ─┬─► aprovado ──► estornado
          ├─► recusado (final)
          └─► cancelado (final)
```

## Documentação da API

Base: `http://localhost:3000/api`. Erros seguem o padrão:

```json
{ "erro": { "codigo": "VALIDACAO", "mensagem": "Revise os campos destacados", "campos": { "cpf": "CPF inválido" } } }
```

### `GET /api/produtos`

```bash
curl http://localhost:3000/api/produtos
```

```json
{ "produtos": [ { "id": 1, "nome": "Café especial em grãos 250g", "descricao": "…", "precoCentavos": 3990, "emoji": "☕" } ] }
```

### `POST /api/pedidos`

Cria o pedido e a cobrança PIX. `simular` (`"aprovado"`/`"recusado"`) só é
honrado com `SIMULACAO_ATIVA=true` e força o resultado no staging.

```bash
curl -X POST http://localhost:3000/api/pedidos \
  -H 'content-type: application/json' \
  -d '{
    "cliente": { "nome": "Ana Souza", "email": "ana@exemplo.com", "cpf": "529.982.247-25" },
    "itens": [ { "produtoId": 1, "quantidade": 2 } ],
    "simular": "aprovado"
  }'
```

`201`:

```json
{
  "codigo": "9f3d…",
  "status": "aprovado",
  "totalCentavos": 7980,
  "moeda": "BRL",
  "criadoEm": "2026-12-28T…",
  "clienteNome": "Ana Souza",
  "itens": [ { "nome": "Café especial…", "quantidade": 2, "precoUnitarioCentavos": 3990, "subtotalCentavos": 7980 } ],
  "pix": { "codigo": "…", "qrCodeDataUrl": "data:image/png;base64,…" }
}
```

Validações: nome 3–120, e-mail RFC, CPF com dígitos verificadores, quantidade
1–10 por item (máx.), produto existente e ativo, sem duplicados. Falha →
`422` com `erro.campos`. E-mail e CPF **nunca** aparecem nas respostas.

### `GET /api/pedidos/:codigo`

```bash
curl http://localhost:3000/api/pedidos/9f3d…
```

Estado atual do pedido (fonte da verdade = nosso banco). `404` para código
inexistente.

### `POST /api/pedidos/:codigo/acoes` — apenas com simulação ativa

Espelha as ações de teste do staging do gateway:

```bash
curl -X POST http://localhost:3000/api/pedidos/9f3d…/acoes \
  -H 'content-type: application/json' -d '{ "acao": "aprovar" }'
```

| `acao` | De → Para | HTTP se inválida |
|---|---|---|
| `aprovar` | pendente → aprovado | `409` |
| `recusar` | pendente → recusado | `409` |
| `cancelar` | pendente → cancelado | `409` |
| `estornar` | aprovado → estornado | `409` |

Ação desconhecida → `422`; com a simulação desligada, a rota não existe (`404`).

### `GET /health`

`{ "status": "ok" }` — healthcheck simples.

## Testes

```bash
npm test                          # unitários + integração HTTP (sem rede/banco)
docker compose up -d db
TEST_DATABASE_URL=postgres://loja:loja@localhost:5432/loja npm test   # + testes dos repositórios no PG real
```

Cobertura por área: máquina de estados, validação de CPF, conversão
monetária, cliente do gateway (headers, retry, timeout, erros 401/429/5xx),
serviço de pedidos (total server-side, regras de transição, não-persistência
em falha do gateway), API (contratos de erro, segurança de serialização) e
páginas (fallback sem JS, simulação, 404s).

## Segurança

- `helmet` com CSP restritiva (scripts e estilos só do próprio domínio + Google Fonts; imagens `data:` para o QR).
- Rate limit na API (padrão 60 req/min por IP; o staging do gateway limita 120/min).
- SQL 100% parametrizado; EJS com escape padrão (`<%= %>`).
- Token do gateway só no servidor, via env; nunca serializado para o frontend.
- Pedidos endereçados por UUID não sequencial; CPF/e-mail fora das respostas da API.
- Erros 5xx genéricos para fora, detalhes só no log do servidor.

## Estrutura

```
src/
  dominio/status.js        máquina de estados do pedido
  util/                    cpf, dinheiro (puros, testados)
  gateway/                 cliente do staging JSF + mock em memória
  servicos/pedidos.js      regras de negócio (injeção de dependências)
  repositorios/            acesso pg (produtos, pedidos)
  db/                      pool, migrador, sql/001_init.sql (schema + seeds)
  http/rotas/              páginas (EJS) e API REST
  http/middlewares/erros.js  tratamento central de erros
  http/serializadores.js   o que pode (e o que não pode) sair na API
  app.js / server.js       app de teste × bootstrap real
views/                     EJS (catálogo, checkout, pedido, erro, 404)
public/                    CSS e JS de cliente
tests/                     unit/ e integracao/ (node:test)
```

## Uso de inteligência artificial

Este projeto foi desenvolvido com assistência de IA (Claude Code) em todas as
etapas: scaffold, implementação, testes e documentação. Fluxo de trabalho:
requisitos do desafio lidos e decompostos por mim; código escrito
iterativamente com a IA em ciclos de teste (testes primeiro, implementação
depois); revisão manual das decisões de arquitetura, segurança e copy. O
resultado final — incluindo a máquina de estados, as regras de validação e o
tratamento de erros — foi revisado e validado executando a suíte de testes
(103 testes) e o fluxo completo em Docker.

## Commits

Histórico em [Conventional Commits](https://www.conventionalcommits.org/pt-br/):
`feat:`, `fix:`, `test:`, `docs:`, `chore:`, `style:`.
