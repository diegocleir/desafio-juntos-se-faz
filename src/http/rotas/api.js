import { Router } from 'express';
import qrcode from 'qrcode';

import { pedidoParaJson, produtoParaJson } from '../serializadores.js';

/**
 * API REST pública da loja. Handlers finos: validam o envelope HTTP e
 * delegam a lógica ao ServicoPedidos.
 */
export function rotasApi({ configuracao, servicoPedidos }) {
  const router = Router();

  router.get('/produtos', async (req, res, next) => {
    try {
      const produtos = await servicoPedidos.listarProdutos();
      res.json({ produtos: produtos.map(produtoParaJson) });
    } catch (erro) {
      next(erro);
    }
  });

  router.post('/pedidos', async (req, res, next) => {
    try {
      const pedido = await servicoPedidos.criarPedido({
        itens: req.body?.itens,
        cliente: req.body?.cliente,
        // "simular" só é honrado com a simulação ativa (safety net de produção)
        simularStatus: configuracao.simulacaoAtiva ? (req.body?.simular ?? null) : null,
      });

      const qrCodeDataUrl = pedido.pixCode
        ? await qrcode.toDataURL(pedido.pixCode, { margin: 1, width: 256 })
        : undefined;

      res.status(201).json(pedidoParaJson(pedido, { qrCodeDataUrl }));
    } catch (erro) {
      next(erro);
    }
  });

  router.get('/pedidos/:codigo', async (req, res, next) => {
    try {
      const pedido = await servicoPedidos.obterPedidoPublico(req.params.codigo);
      res.json(pedidoParaJson(pedido));
    } catch (erro) {
      next(erro);
    }
  });

  // Endpoints de simulação: existem apenas com SIMULACAO_ATIVA=true,
  // espelhando as ações de teste do staging do gateway
  if (configuracao.simulacaoAtiva) {
    router.post('/pedidos/:codigo/acoes', async (req, res, next) => {
      try {
        const pedido = await servicoPedidos.simularStatus(req.params.codigo, req.body?.acao);
        res.json(pedidoParaJson(pedido));
      } catch (erro) {
        next(erro);
      }
    });
  }

  return router;
}
