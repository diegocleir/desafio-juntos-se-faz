/**
 * Middleware central de erros.
 *
 * - Requisições de API recebem sempre JSON no formato { erro: {...} }
 * - Páginas recebem a view de erro
 * - Erros conhecidos (com `codigo`) exibem sua mensagem; inesperados viram
 *   mensagem genérica e são logados — internals nunca vazam para o cliente
 */

export function middlewareErros(erro, req, res, _next) {
  // JSON quebrado no body (express.json)
  if (erro.type === 'entity.parse.failed' || erro.type === 'entity.too.large') {
    return res.status(400).json({
      erro: { codigo: 'CORPO_INVALIDO', mensagem: 'Corpo da requisição inválido' },
    });
  }

  const statusHttp = Number.isInteger(erro.statusHttp) ? erro.statusHttp : 500;

  if (statusHttp >= 500) {
    console.error(`[erro] ${req.method} ${req.originalUrl}:`, erro);
  }

  const mensagem = erro.codigo ? erro.message : 'Erro interno inesperado. Tente novamente.';
  const corpoErro = {
    erro: {
      codigo: erro.codigo ?? 'ERRO_INTERNO',
      mensagem,
      ...(erro.campos ? { campos: erro.campos } : {}),
    },
  };

  if (req.path.startsWith('/api')) {
    return res.status(statusHttp).json(corpoErro);
  }

  return res.status(statusHttp).render('erro', { statusHttp, mensagem });
}

/** 404 em JSON para qualquer rota /api que não exista. */
export function api404(req, res) {
  res.status(404).json({ erro: { codigo: 'NAO_ENCONTRADO', mensagem: 'Rota não encontrada' } });
}
