/**
 * Serviço de pedidos: orquestra validação de negócio, integração com o
 * gateway e persistência. Recebe as dependências por injeção, o que permite
 * testar a lógica sem banco nem gateway reais.
 */

import { randomUUID } from 'node:crypto';

import { STATUS, transicionar } from '../dominio/status.js';
import { ErroValidacao, ErroNaoEncontrado } from '../http/erros.js';
import { cpfValido, limparCpf } from '../util/cpf.js';

/** Vocabulário do gateway (inglês) ↔ domínio (português). */
const GATEWAY_PARA_DOMINIO = Object.freeze({
  pending: STATUS.pendente,
  approved: STATUS.aprovado,
  declined: STATUS.recusado,
  cancelled: STATUS.cancelado,
  refunded: STATUS.estornado,
});

const DOMINIO_PARA_GATEWAY = Object.freeze({
  [STATUS.aprovado]: 'approved',
  [STATUS.recusado]: 'declined',
  [STATUS.cancelado]: 'cancelled',
  [STATUS.estornado]: 'refunded',
});

const ACAO_PARA_STATUS = Object.freeze({
  aprovar: STATUS.aprovado,
  recusar: STATUS.recusado,
  cancelar: STATUS.cancelado,
  estornar: STATUS.estornado,
});

const QUANTIDADE_MAXIMA = 10;
const REGEX_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class ServicoPedidos {
  constructor({ repoProdutos, repoPedidos, gateway }) {
    this.repoProdutos = repoProdutos;
    this.repoPedidos = repoPedidos;
    this.gateway = gateway;
  }

  listarProdutos() {
    return this.repoProdutos.listarAtivos();
  }

  async obterProduto(id) {
    const produto = await this.repoProdutos.buscarPorId(id);
    if (!produto || !produto.ativo) {
      throw new ErroNaoEncontrado('Produto não encontrado');
    }
    return produto;
  }

  /**
   * Cria pedido + cobrança PIX no gateway. O total é sempre calculado a
   * partir dos preços persistidos — nunca confiando em valores do cliente.
   */
  async criarPedido({ itens, cliente, simularStatus = null }) {
    const itensValidos = this.#validar(itens ?? [], cliente ?? {}, simularStatus);

    const ids = itensValidos.map((item) => item.produtoId);
    const produtos = await this.repoProdutos.buscarPorIds(ids);
    const porId = new Map(produtos.map((p) => [p.id, p]));

    if (produtos.length !== ids.length || produtos.some((p) => !p.ativo)) {
      throw new ErroValidacao({ itens: 'Um ou mais produtos não estão disponíveis' }, 'Produto indisponível');
    }

    const itensResolvidos = itensValidos.map((item) => {
      const produto = porId.get(item.produtoId);
      return {
        produtoId: produto.id,
        nome: produto.nome,
        quantidade: item.quantidade,
        precoUnitarioCentavos: produto.precoCentavos,
        subtotalCentavos: produto.precoCentavos * item.quantidade,
      };
    });

    const totalCentavos = itensResolvidos.reduce((soma, item) => soma + item.subtotalCentavos, 0);
    const codigo = randomUUID();

    const argumentosGateway = { valorCentavos: totalCentavos, referencia: codigo };
    if (simularStatus) {
      argumentosGateway.simularStatus = DOMINIO_PARA_GATEWAY[simularStatus];
    }

    const pagamento = await this.gateway.criarPix(argumentosGateway);
    const status = GATEWAY_PARA_DOMINIO[pagamento.status] ?? STATUS.pendente;

    return this.repoPedidos.criar({
      codigo,
      status,
      clienteNome: cliente.nome.trim(),
      clienteEmail: cliente.email.trim().toLowerCase(),
      clienteCpf: limparCpf(cliente.cpf),
      totalCentavos,
      moeda: 'BRL',
      gatewayPagamentoId: pagamento.id,
      gatewayMetodo: 'pix',
      pixCode: pagamento.pixCode,
      itens: itensResolvidos,
    });
  }

  async obterPedidoPublico(codigo) {
    const pedido = await this.repoPedidos.buscarPorCodigo(codigo);

    if (!pedido) {
      throw new ErroNaoEncontrado('Pedido não encontrado');
    }

    return pedido;
  }

  /**
   * Dispara uma ação de simulação (aprovar/recusar/cancelar/estornar).
   * Valida a transição ANTES de chamar o gateway: estados inválidos nunca
   * chegam ao mundo externo.
   */
  async simularStatus(codigo, acao) {
    const destino = ACAO_PARA_STATUS[acao];
    if (!destino) {
      throw new ErroValidacao({ acao: 'Ação inválida' }, 'Ação de simulação desconhecida');
    }

    const pedido = await this.obterPedidoPublico(codigo);
    const novoStatus = transicionar(pedido.status, destino);

    await this.gateway[acao](pedido.gatewayPagamentoId);

    return this.repoPedidos.atualizarStatus(pedido.id, novoStatus);
  }

  #validar(itens, cliente, simularStatus) {
    const campos = {};

    if (typeof cliente.nome !== 'string' || cliente.nome.trim().length < 3 || cliente.nome.trim().length > 120) {
      campos.nome = 'Informe o nome completo';
    }

    if (typeof cliente.email !== 'string' || cliente.email.length > 254 || !REGEX_EMAIL.test(cliente.email)) {
      campos.email = 'E-mail inválido';
    }

    if (!cpfValido(cliente.cpf)) {
      campos.cpf = 'CPF inválido';
    }

    if (simularStatus && !(simularStatus in DOMINIO_PARA_GATEWAY)) {
      campos.simularStatus = 'Use "aprovado" ou "recusado" para simular o pagamento';
    }

    if (!Array.isArray(itens) || itens.length === 0) {
      campos.itens = 'Selecione ao menos um produto';
      throw new ErroValidacao(campos);
    }

    const vistos = new Set();
    const itensValidos = itens.map((item) => {
      const produtoId = Number(item?.produtoId);
      const quantidade = Number(item?.quantidade);

      if (!Number.isInteger(produtoId) || produtoId <= 0) {
        throw new ErroValidacao({ itens: 'Produto inválido' });
      }
      if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > QUANTIDADE_MAXIMA) {
        throw new ErroValidacao({ itens: `Quantidade deve ser entre 1 e ${QUANTIDADE_MAXIMA}` });
      }
      if (vistos.has(produtoId)) {
        throw new ErroValidacao({ itens: 'Remova os produtos duplicados' });
      }
      vistos.add(produtoId);

      return { produtoId, quantidade };
    });

    if (Object.keys(campos).length > 0) {
      throw new ErroValidacao(campos);
    }

    return itensValidos;
  }
}
