import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

import { criarApp } from '../../src/app.js';
import { ServicoPedidos } from '../../src/servicos/pedidos.js';

const PRODUTOS = [
  { id: 1, nome: 'Café especial', descricao: 'Torra média', precoCentavos: 3990, emoji: '☕', ativo: true },
];

const CLIENTE_VALIDO = { nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: '529.982.247-25' };

function montarApp({ simulacaoAtiva = true } = {}) {
  const repoProdutos = {
    listarAtivos: async () => PRODUTOS,
    buscarPorId: async (id) => PRODUTOS.find((p) => p.id === id) ?? null,
    buscarPorIds: async (ids) => PRODUTOS.filter((p) => ids.includes(p.id)),
  };

  const gravados = [];
  const repoPedidos = {
    criar: async (pedido) => {
      gravados.push({ ...pedido, id: `ped_${gravados.length + 1}` });
      return gravados.at(-1);
    },
    buscarPorCodigo: async (codigo) => gravados.find((p) => p.codigo === codigo) ?? null,
    atualizarStatus: async (id, status) => {
      const pedido = gravados.find((p) => p.id === id);
      pedido.status = status;
      return pedido;
    },
  };

  const gateway = {
    criarPix: async ({ simularStatus }) => ({
      id: 'pay_fake',
      status: simularStatus ?? 'pending',
      pixCode: 'PIX-FAKE-123',
    }),
    aprovar: async (id) => ({ id, status: 'approved' }),
    recusar: async (id) => ({ id, status: 'declined' }),
    cancelar: async (id) => ({ id, status: 'cancelled' }),
    estornar: async (id) => ({ id, status: 'refunded' }),
  };

  const servicoPedidos = new ServicoPedidos({ repoProdutos, repoPedidos, gateway });
  const app = criarApp({
    configuracao: { simulacaoAtiva, limiteRequisicoesPorMinuto: 10000 },
    servicoPedidos,
  });

  return { app };
}

async function criarPedidoValido(app) {
  return request(app)
    .post('/api/pedidos')
    .send({ cliente: CLIENTE_VALIDO, itens: [{ produtoId: 1, quantidade: 2 }] });
}

describe('GET /api/produtos', () => {
  it('lista produtos com preço em centavos', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/api/produtos');

    assert.equal(resposta.status, 200);
    assert.match(resposta.headers['content-type'], /application\/json/);
    assert.equal(resposta.body.produtos[0].precoCentavos, 3990);
  });

  it('envia cabeçalhos de segurança (helmet)', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/api/produtos');

    assert.equal(resposta.headers['x-content-type-options'], 'nosniff');
  });
});

describe('POST /api/pedidos', () => {
  it('rejeita corpo vazio com 422 e mensagens por campo', async () => {
    const { app } = montarApp();

    const resposta = await request(app).post('/api/pedidos').send({});

    assert.equal(resposta.status, 422);
    assert.equal(resposta.body.erro.codigo, 'VALIDACAO');
    assert.ok(resposta.body.erro.campos.nome);
    assert.ok(resposta.body.erro.campos.email);
    assert.ok(resposta.body.erro.campos.cpf);
    assert.ok(resposta.body.erro.campos.itens);
  });

  it('rejeita CPF inválido apontando o campo', async () => {
    const { app } = montarApp();

    const resposta = await request(app)
      .post('/api/pedidos')
      .send({ cliente: { ...CLIENTE_VALIDO, cpf: '123' }, itens: [{ produtoId: 1, quantidade: 1 }] });

    assert.equal(resposta.status, 422);
    assert.equal(resposta.body.erro.campos.cpf, 'CPF inválido');
  });

  it('rejeita produto inexistente', async () => {
    const { app } = montarApp();

    const resposta = await request(app)
      .post('/api/pedidos')
      .send({ cliente: CLIENTE_VALIDO, itens: [{ produtoId: 999, quantidade: 1 }] });

    assert.equal(resposta.status, 422);
    assert.equal(resposta.body.erro.codigo, 'VALIDACAO');
  });

  it('cria pedido com PIX e não vaza dados sensíveis do cliente', async () => {
    const { app } = montarApp();

    const resposta = await criarPedidoValido(app);

    assert.equal(resposta.status, 201);
    assert.match(resposta.body.codigo, /^[0-9a-f-]{36}$/);
    assert.equal(resposta.body.status, 'pendente');
    assert.equal(resposta.body.totalCentavos, 7980);
    assert.equal(resposta.body.pix.codigo, 'PIX-FAKE-123');
    assert.ok(resposta.body.pix.qrCodeDataUrl.startsWith('data:image/png;base64,'));

    const texto = JSON.stringify(resposta.body);
    assert.equal(texto.includes('52998224725'), false, 'CPF não deve aparecer na resposta');
  });

  it('honra "simular" para forçar recusa no sandbox', async () => {
    const { app } = montarApp();

    const resposta = await request(app)
      .post('/api/pedidos')
      .send({ cliente: CLIENTE_VALIDO, itens: [{ produtoId: 1, quantidade: 1 }], simular: 'recusado' });

    assert.equal(resposta.status, 201);
    assert.equal(resposta.body.status, 'recusado');
  });
});

describe('GET /api/pedidos/:codigo', () => {
  it('devolve o pedido pelo código público', async () => {
    const { app } = montarApp();
    const criado = await criarPedidoValido(app);

    const resposta = await request(app).get(`/api/pedidos/${criado.body.codigo}`);

    assert.equal(resposta.status, 200);
    assert.equal(resposta.body.status, 'pendente');
    assert.equal(resposta.body.itens[0].nome, 'Café especial');
    assert.equal(resposta.body.totalCentavos, 7980);
  });

  it('devolve 404 com padrão de erro para código inexistente', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/api/pedidos/nao-existe');

    assert.equal(resposta.status, 404);
    assert.equal(resposta.body.erro.codigo, 'NAO_ENCONTRADO');
  });
});

describe('POST /api/pedidos/:codigo/acoes (simulação)', () => {
  it('aprova um pedido pendente', async () => {
    const { app } = montarApp();
    const criado = await criarPedidoValido(app);

    const resposta = await request(app)
      .post(`/api/pedidos/${criado.body.codigo}/acoes`)
      .send({ acao: 'aprovar' });

    assert.equal(resposta.status, 200);
    assert.equal(resposta.body.status, 'aprovado');
  });

  it('rejeita ação desconhecida com 422', async () => {
    const { app } = montarApp();
    const criado = await criarPedidoValido(app);

    const resposta = await request(app)
      .post(`/api/pedidos/${criado.body.codigo}/acoes`)
      .send({ acao: 'explodir' });

    assert.equal(resposta.status, 422);
  });

  it('rejeita transição inválida com 409', async () => {
    const { app } = montarApp();
    const criado = await criarPedidoValido(app);
    await request(app).post(`/api/pedidos/${criado.body.codigo}/acoes`).send({ acao: 'aprovar' });

    const resposta = await request(app)
      .post(`/api/pedidos/${criado.body.codigo}/acoes`)
      .send({ acao: 'recusar' });

    assert.equal(resposta.status, 409);
    assert.equal(resposta.body.erro.codigo, 'TRANSICAO_INVALIDA');
  });

  it('não expõe o endpoint quando a simulação está desativada', async () => {
    const { app } = montarApp({ simulacaoAtiva: false });
    const criado = await criarPedidoValido(app);

    const resposta = await request(app)
      .post(`/api/pedidos/${criado.body.codigo}/acoes`)
      .send({ acao: 'aprovar' });

    assert.equal(resposta.status, 404);
  });
});

describe('rotas de API desconhecidas', () => {
  it('respondem 404 em JSON, não em HTML', async () => {
    const { app } = montarApp();

    const resposta = await request(app).get('/api/nao-existe');

    assert.equal(resposta.status, 404);
    assert.match(resposta.headers['content-type'], /application\/json/);
  });
});
