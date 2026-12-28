import { Router } from 'express';
import qrcode from 'qrcode';

import { STATUS } from '../../dominio/status.js';

/** Textos por status — apresentação pura, o domínio não conhece rótulos. */
const STATUS_VIEW = Object.freeze({
  [STATUS.pendente]: {
    rotulo: 'Aguardando pagamento',
    descricao: 'Escaneie o QR Code ou copie o código para pagar no seu banco.',
  },
  [STATUS.aprovado]: { rotulo: 'Pagamento aprovado', descricao: 'Recebemos seu PIX. Obrigado pela compra!' },
  [STATUS.recusado]: { rotulo: 'Pagamento recusado', descricao: 'O banco recusou o pagamento. Você pode tentar de novo.' },
  [STATUS.cancelado]: { rotulo: 'Pedido cancelado', descricao: 'Este pedido foi cancelado.' },
  [STATUS.estornado]: { rotulo: 'Pagamento estornado', descricao: 'O valor pago foi devolvido.' },
});

/** Ações de simulação permitidas por status (espelha a máquina de estados). */
const ACAO_SIMULACAO = Object.freeze({
  [STATUS.aprovado]: { acao: 'aprovar', rotulo: 'Simular pagamento aprovado', classe: 'botao' },
  [STATUS.recusado]: { acao: 'recusar', rotulo: 'Simular pagamento recusado', classe: 'botao botao-contorno' },
  [STATUS.cancelado]: { acao: 'cancelar', rotulo: 'Simular cancelamento', classe: 'botao botao-contorno' },
  [STATUS.estornado]: { acao: 'estornar', rotulo: 'Simular estorno', classe: 'botao botao-contorno' },
});

const TRANSICOES_ACOES = Object.freeze({
  [STATUS.pendente]: [STATUS.aprovado, STATUS.recusado, STATUS.cancelado],
  [STATUS.aprovado]: [STATUS.estornado],
  [STATUS.recusado]: [],
  [STATUS.cancelado]: [],
  [STATUS.estornado]: [],
});

function acoesDisponiveis(status) {
  return (TRANSICOES_ACOES[status] ?? []).map((destino) => ACAO_SIMULACAO[destino]);
}

export function rotasPaginas({ configuracao, servicoPedidos }) {
  const router = Router();

  router.get('/', async (req, res, next) => {
    try {
      const produtos = await servicoPedidos.listarProdutos();
      res.render('catalogo', { titulo: 'Produtos artesanais', produtos });
    } catch (erro) {
      next(erro);
    }
  });

  router.get('/checkout', async (req, res, next) => {
    try {
      const produto = await servicoPedidos.obterProduto(Number(req.query.produto));
      res.render('checkout', { titulo: 'Finalizar compra', produto, erros: {}, valores: {} });
    } catch (erro) {
      next(erro);
    }
  });

  // Fallback sem JavaScript: o mesmo fluxo do checkout.js, server-rendered
  router.post('/checkout', async (req, res, next) => {
    const { cliente, itens } = req.body;
    try {
      const pedido = await servicoPedidos.criarPedido({ itens: itens ?? [], cliente: cliente ?? {} });
      res.redirect(303, `/pedidos/${pedido.codigo}`);
    } catch (erro) {
      if (erro.codigo !== 'VALIDACAO') {
        return next(erro);
      }
      try {
        const produto = await servicoPedidos.obterProduto(Number(itens?.[0]?.produtoId));
        res
          .status(422)
          .render('checkout', { titulo: 'Finalizar compra', produto, erros: erro.campos ?? {}, valores: req.body });
      } catch (erroProduto) {
        next(erroProduto);
      }
    }
  });

  router.get('/pedidos/:codigo', async (req, res, next) => {
    try {
      const pedido = await servicoPedidos.obterPedidoPublico(req.params.codigo);
      await renderizarPedido(res, pedido, { configuracao });
    } catch (erro) {
      next(erro);
    }
  });

  router.post('/pedidos/:codigo/simular', async (req, res, next) => {
    try {
      const pedido = await servicoPedidos.simularStatus(req.params.codigo, req.body.acao);
      res.redirect(303, `/pedidos/${pedido.codigo}`);
    } catch (erro) {
      if (erro.codigo === 'TRANSICAO_INVALIDA' || erro.codigo === 'VALIDACAO') {
        try {
          const pedido = await servicoPedidos.obterPedidoPublico(req.params.codigo);
          return await renderizarPedido(res, pedido, { configuracao, aviso: erro.message, statusHttp: 409 });
        } catch (erroBusca) {
          return next(erroBusca);
        }
      }
      next(erro);
    }
  });

  async function renderizarPedido(res, pedido, { aviso = null, statusHttp = 200 }) {
    const qrCodeDataUrl =
      pedido.status === STATUS.pendente && pedido.pixCode
        ? await qrcode.toDataURL(pedido.pixCode, { margin: 1, width: 256 })
        : null;

    res.status(statusHttp).render('pedido', {
      titulo: `Pedido ${pedido.codigo.slice(0, 8)}`,
      pedido,
      statusView: STATUS_VIEW[pedido.status],
      acoes: configuracao.simulacaoAtiva ? acoesDisponiveis(pedido.status) : [],
      qrCodeDataUrl,
      aviso,
    });
  }

  return router;
}
