import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { criarApp } from '../../src/app.js';
import { ServicoPedidos } from '../../src/servicos/pedidos.js';
import { GatewayMock } from '../../src/gateway/mock.js';

const PRODUTOS = [
  { id: 1, nome: 'Café especial', descricao: 'Torra média, notas de cacau', precoCentavos: 3990, emoji: '☕', ativo: true },
  { id: 2, nome: 'Mel artesanal', descricao: 'Puro silvestre', precoCentavos: 2590, emoji: '🍯', ativo: true },
];

function montarApp({ simulacaoAtiva = true } = {}) {
  const repoProdutos = {
    listarAtivos: async () => PRODUTOS,
    buscarPorId: async (id) => PRODUTOS.find((p) => p.id === id) ?? null,
    buscarPorIds: async (ids) => PRODUTOS.filter((p) => ids.includes(p.id)),
  };

  const gravados = [];
  const repoPedidos = {
    criar: async (pedido) => {
      const gravado = { ...pedido, id: `ped_${gravados.length + 1}`, criadoEm: new Date('2026-12-28T12:00:00Z') };
      gravados.push(gravado);
      return gravado;
    },
    buscarPorCodigo: async (codigo) => gravados.find((p) => p.codigo === codigo) ?? null,
    atualizarStatus: async (id, status) => {
      const pedido = gravados.find((p) => p.id === id);
      pedido.status = status;
      return pedido;
    },
  };

  const servicoPedidos = new ServicoPedidos({
    repoProdutos,
    repoPedidos,
    gateway: new GatewayMock(),
  });

  const app = criarApp({
    configuracao: { simulacaoAtiva, limiteRequisicoesPorMinuto: 10000 },
    servicoPedidos,
  });

  return { app };
}

const CLIENTE_VALIDO = 'cliente[nome]=Ana Souza&cliente[email]=ana@exemplo.com&cliente[cpf]=529.982.247-25';

describe('GET / (catálogo)', () => {
  it('renderiza a vitrine com os produtos', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/');

    assert.equal(resposta.status, 200);
    assert.match(resposta.headers['content-type'], /text\/html/);
    assert.match(resposta.text, /Café especial/);
    assert.match(resposta.text, /Mel artesanal/);
    assert.match(resposta.text, /R\$ 39,90/);
  });
});

describe('GET /checkout', () => {
  it('renderiza o formulário com o produto escolhido', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/checkout?produto=1');

    assert.equal(resposta.status, 200);
    assert.match(resposta.text, /Café especial/);
    assert.match(resposta.text, /name="cliente\[nome\]"/);
    assert.match(resposta.text, /name="cliente\[cpf\]"/);
  });

  it('devolve 404 em HTML para produto inexistente', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/checkout?produto=999');

    assert.equal(resposta.status, 404);
    assert.match(resposta.headers['content-type'], /text\/html/);
    assert.match(resposta.text, /Produto não encontrado/);
  });
});

describe('POST /checkout (fallback sem JavaScript)', () => {
  it('cria o pedido e redireciona para o acompanhamento', async () => {
    const { app } = montarApp();

    const resposta = await request(app)
      .post('/checkout')
      .type('form')
      .send(`${CLIENTE_VALIDO}&itens[0][produtoId]=1&itens[0][quantidade]=1`);

    assert.equal(resposta.status, 303);
    assert.match(resposta.headers.location, /^\/pedidos\/[0-9a-f-]{36}$/);
  });

  it('re-renderiza o checkout com 422 quando os dados são inválidos', async () => {
    const { app } = montarApp();

    const resposta = await request(app)
      .post('/checkout')
      .type('form')
      .send('cliente[nome]=&cliente[email]=ruim&cliente[cpf]=111&itens[0][produtoId]=1&itens[0][quantidade]=1');

    assert.equal(resposta.status, 422);
    assert.match(resposta.text, /CPF inválido/);
  });
});

describe('GET /pedidos/:codigo (acompanhamento)', () => {
  it('mostra status, código PIX e botões de simulação', async () => {
    const { app } = montarApp();
    const criado = await request(app)
      .post('/api/pedidos')
      .send({ cliente: { nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: '529.982.247-25' }, itens: [{ produtoId: 1, quantidade: 1 }] });

    const resposta = await request(app).get(`/pedidos/${criado.body.codigo}`);

    assert.equal(resposta.status, 200);
    assert.match(resposta.text, /Aguardando pagamento/);
    assert.ok(resposta.text.includes(criado.body.pix.codigo), 'página deve exibir o código PIX');
    assert.match(resposta.text, /Simular pagamento aprovado/);
  });

  it('esconde os botões de simulação quando desativada', async () => {
    const { app } = montarApp({ simulacaoAtiva: false });
    const criado = await request(app)
      .post('/api/pedidos')
      .send({ cliente: { nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: '529.982.247-25' }, itens: [{ produtoId: 1, quantidade: 1 }] });

    const resposta = await request(app).get(`/pedidos/${criado.body.codigo}`);

    assert.equal(resposta.status, 200);
    assert.doesNotMatch(resposta.text, /Simular pagamento aprovado/);
  });

  it('devolve 404 em HTML para código inexistente', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/pedidos/nao-existe');

    assert.equal(resposta.status, 404);
    assert.match(resposta.text, /Pedido não encontrado/);
  });
});

describe('POST /pedidos/:codigo/simular', () => {
  it('aplica a ação e redireciona de volta', async () => {
    const { app } = montarApp();
    const criado = await request(app)
      .post('/api/pedidos')
      .send({ cliente: { nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: '529.982.247-25' }, itens: [{ produtoId: 1, quantidade: 1 }] });

    const resposta = await request(app)
      .post(`/pedidos/${criado.body.codigo}/simular`)
      .type('form')
      .send('acao=aprovar');

    assert.equal(resposta.status, 303);
    assert.equal(resposta.headers.location, `/pedidos/${criado.body.codigo}`);
  });
});

describe('saúde e 404', () => {
  it('GET /health responde ok', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/health');

    assert.equal(resposta.status, 200);
    assert.equal(resposta.body.status, 'ok');
  });

  it('rota HTML desconhecida devolve página 404', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/pagina-que-nao-existe');

    assert.equal(resposta.status, 404);
    assert.match(resposta.text, /não encontrada/i);
  });
});
