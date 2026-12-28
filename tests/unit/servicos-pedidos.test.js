import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { ServicoPedidos } from '../../src/servicos/pedidos.js';
import { ErroTransicaoInvalida } from '../../src/dominio/status.js';
import { ErroValidacao, ErroNaoEncontrado } from '../../src/http/erros.js';
import { ErroIndisponivelGateway } from '../../src/gateway/cliente.js';

const CAFE = { id: 1, nome: 'Café especial', precoCentavos: 3990, ativo: true };
const MEL_INATIVO = { id: 2, nome: 'Mel', precoCentavos: 2500, ativo: false };

const CLIENTE = { nome: 'Ana Souza', email: 'ana@exemplo.com', cpf: '529.982.247-25' };

function repoProdutosFake(produtos = [CAFE]) {
  return {
    buscarPorIds: async (ids) => produtos.filter((p) => ids.includes(p.id)),
  };
}

function repoPedidosFake() {
  const gravados = [];
  return {
    gravados,
    criar: async (pedido) => {
      gravados.push(pedido);
      return pedido;
    },
    buscarPorCodigo: async (codigo) => gravados.find((p) => p.codigo === codigo) ?? null,
    atualizarStatus: async (id, status) => {
      const pedido = gravados.find((p) => p.id === id);
      pedido.status = status;
      return pedido;
    },
  };
}

function gatewayFake() {
  const chamadas = { criarPix: [], acoes: [] };
  const responder =
    (acao, status) =>
    async (idOuArgs) => {
      chamadas.acoes.push([acao, idOuArgs]);
      return { id: String(idOuArgs), status, pixCode: 'PIX-FAKE' };
    };
  return {
    chamadas,
    criarPix: async (args) => {
      chamadas.criarPix.push(args);
      return { id: 'pay_fake_1', status: 'pending', pixCode: 'PIX-FAKE' };
    },
    aprovar: responder('aprovar', 'approved'),
    recusar: responder('recusar', 'declined'),
    cancelar: responder('cancelar', 'cancelled'),
    estornar: responder('estornar', 'refunded'),
  };
}

function montar({ produtos = [CAFE], gateway = gatewayFake() } = {}) {
  const repoPedidos = repoPedidosFake();
  const servico = new ServicoPedidos({
    repoProdutos: repoProdutosFake(produtos),
    repoPedidos,
    gateway,
  });
  return { servico, repoPedidos, gateway };
}

describe('ServicoPedidos.criarPedido', () => {
  it('calcula o total a partir dos preços do banco, nunca do cliente', async () => {
    const { servico, repoPedidos } = montar();

    const pedido = await servico.criarPedido({
      itens: [{ produtoId: 1, quantidade: 2 }],
      cliente: CLIENTE,
    });

    assert.equal(pedido.totalCentavos, 7980);
    assert.equal(pedido.itens.length, 1);
    assert.equal(pedido.itens[0].precoUnitarioCentavos, 3990);
    assert.equal(repoPedidos.gravados.length, 1);
  });

  it('chama o gateway com o total em centavos e persiste o retorno', async () => {
    const { servico, gateway } = montar();

    const pedido = await servico.criarPedido({ itens: [{ produtoId: 1, quantidade: 1 }], cliente: CLIENTE });

    assert.equal(gateway.chamadas.criarPix[0].valorCentavos, 3990);
    assert.equal(gateway.chamadas.criarPix[0].referencia, pedido.codigo);
    assert.equal(pedido.gatewayPagamentoId, 'pay_fake_1');
    assert.equal(pedido.pixCode, 'PIX-FAKE');
    assert.equal(pedido.status, 'pendente');
  });

  it('gera um código público não sequencial', async () => {
    const { servico } = montar();

    const pedido = await servico.criarPedido({ itens: [{ produtoId: 1, quantidade: 1 }], cliente: CLIENTE });

    assert.match(pedido.codigo, /^[0-9a-f-]{36}$/);
  });

  it('rejeita produto inexistente sem chamar o gateway', async () => {
    const { servico, gateway } = montar({ produtos: [] });

    await assert.rejects(
      () => servico.criarPedido({ itens: [{ produtoId: 99, quantidade: 1 }], cliente: CLIENTE }),
      ErroValidacao,
    );
    assert.equal(gateway.chamadas.criarPix.length, 0);
  });

  it('rejeita produto inativo', async () => {
    const { servico } = montar({ produtos: [MEL_INATIVO] });

    await assert.rejects(
      () => servico.criarPedido({ itens: [{ produtoId: 2, quantidade: 1 }], cliente: CLIENTE }),
      ErroValidacao,
    );
  });

  it('rejeita produto duplicado na lista de itens', async () => {
    const { servico } = montar();

    await assert.rejects(
      () =>
        servico.criarPedido({
          itens: [
            { produtoId: 1, quantidade: 1 },
            { produtoId: 1, quantidade: 2 },
          ],
          cliente: CLIENTE,
        }),
      ErroValidacao,
    );
  });

  it('rejeita quantidade fora do intervalo 1-10', async () => {
    const { servico } = montar();

    await assert.rejects(
      () => servico.criarPedido({ itens: [{ produtoId: 1, quantidade: 0 }], cliente: CLIENTE }),
      ErroValidacao,
    );
    await assert.rejects(
      () => servico.criarPedido({ itens: [{ produtoId: 1, quantidade: 11 }], cliente: CLIENTE }),
      ErroValidacao,
    );
  });

  it('rejeita CPF inválido', async () => {
    const { servico } = montar();

    try {
      await servico.criarPedido({
        itens: [{ produtoId: 1, quantidade: 1 }],
        cliente: { ...CLIENTE, cpf: '111.111.111-11' },
      });
      assert.fail('deveria ter lançado ErroValidacao');
    } catch (erro) {
      assert.ok(erro instanceof ErroValidacao);
      assert.equal(erro.campos.cpf, 'CPF inválido');
    }
  });

  it('rejeita e-mail com formato inválido', async () => {
    const { servico } = montar();

    try {
      await servico.criarPedido({
        itens: [{ produtoId: 1, quantidade: 1 }],
        cliente: { ...CLIENTE, email: 'nao-e-email' },
      });
      assert.fail('deveria ter lançado ErroValidacao');
    } catch (erro) {
      assert.ok(erro instanceof ErroValidacao);
      assert.ok(erro.campos.email);
    }
  });

  it('não persiste o pedido quando o gateway falha', async () => {
    const gateway = gatewayFake();
    gateway.criarPix = async () => {
      throw new ErroIndisponivelGateway('teste');
    };
    const { servico, repoPedidos } = montar({ gateway });

    await assert.rejects(
      () => servico.criarPedido({ itens: [{ produtoId: 1, quantidade: 1 }], cliente: CLIENTE }),
      ErroIndisponivelGateway,
    );
    assert.equal(repoPedidos.gravados.length, 0);
  });

  it('permite criar já aprovado/recusado no modo de simulação', async () => {
    const gateway = gatewayFake();
    gateway.criarPix = async (args) => {
      gateway.chamadas.criarPix.push(args);
      return { id: 'pay_aprovado', status: args.simularStatus, pixCode: 'PIX-FAKE' };
    };
    const { servico } = montar({ gateway });

    const pedido = await servico.criarPedido({
      itens: [{ produtoId: 1, quantidade: 1 }],
      cliente: CLIENTE,
      simularStatus: 'aprovado',
    });

    assert.equal(gateway.chamadas.criarPix[0].simularStatus, 'approved');
    assert.equal(pedido.status, 'aprovado');
  });
});

describe('ServicoPedidos.simularStatus', () => {
  it('aprova um pedido pendente e chama o gateway', async () => {
    const { servico } = montar();
    const pedido = await servico.criarPedido({ itens: [{ produtoId: 1, quantidade: 1 }], cliente: CLIENTE });
    const gateway = servico.gateway;

    const atualizado = await servico.simularStatus(pedido.codigo, 'aprovar');

    assert.equal(atualizado.status, 'aprovado');
    assert.deepEqual(gateway.chamadas.acoes, [['aprovar', 'pay_fake_1']]);
  });

  it('rejeita transição inválida sem chamar o gateway', async () => {
    const { servico } = montar();
    const pedido = await servico.criarPedido({ itens: [{ produtoId: 1, quantidade: 1 }], cliente: CLIENTE });
    await servico.simularStatus(pedido.codigo, 'aprovar');
    servico.gateway.chamadas.acoes.length = 0;

    await assert.rejects(() => servico.simularStatus(pedido.codigo, 'cancelar'), ErroTransicaoInvalida);
    assert.equal(servico.gateway.chamadas.acoes.length, 0);
  });

  it('rejeita código de pedido inexistente', async () => {
    const { servico } = montar();

    await assert.rejects(
      () => servico.simularStatus('00000000-0000-0000-0000-000000000000', 'aprovar'),
      ErroNaoEncontrado,
    );
  });

  it('rejeita ação desconhecida', async () => {
    const { servico } = montar();
    const pedido = await servico.criarPedido({ itens: [{ produtoId: 1, quantidade: 1 }], cliente: CLIENTE });

    await assert.rejects(() => servico.simularStatus(pedido.codigo, 'explodir'), ErroValidacao);
  });
});

describe('ServicoPedidos.obterPedidoPublico', () => {
  it('retorna o pedido pelo código público', async () => {
    const { servico } = montar();
    const pedido = await servico.criarPedido({ itens: [{ produtoId: 1, quantidade: 1 }], cliente: CLIENTE });

    const encontrado = await servico.obterPedidoPublico(pedido.codigo);

    assert.equal(encontrado.codigo, pedido.codigo);
    assert.equal(encontrado.pixCode, 'PIX-FAKE');
  });

  it('rejeita código inexistente', async () => {
    const { servico } = montar();

    await assert.rejects(() => servico.obterPedidoPublico('nao-existe'), ErroNaoEncontrado);
  });
});
