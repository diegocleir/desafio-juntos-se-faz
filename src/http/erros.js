/**
 * Erros da aplicação com mapeamento HTTP. O middleware de erros converte
 * qualquer erro (destes, do gateway ou inesperados) numa resposta coerente
 * para API (JSON) ou páginas (HTML).
 */

export class ErroAplicacao extends Error {
  /**
   * @param {string} mensagem Mensagem segura para exibir ao usuário
   * @param {{ statusHttp?: number, codigo?: string, campos?: Record<string, string> }} [detalhes]
   */
  constructor(mensagem, { statusHttp = 500, codigo = 'ERRO_INTERNO', campos } = {}) {
    super(mensagem);
    this.name = this.constructor.name;
    this.statusHttp = statusHttp;
    this.codigo = codigo;
    if (campos) {
      this.campos = campos;
    }
  }

  /** Corpo JSON padronizado de erro da API. */
  paraJson() {
    return {
      erro: {
        codigo: this.codigo,
        mensagem: this.message,
        ...(this.campos ? { campos: this.campos } : {}),
      },
    };
  }
}

export class ErroValidacao extends ErroAplicacao {
  /** @param {Record<string, string>} campos campo → mensagem amigável */
  constructor(campos, mensagem = 'Revise os campos destacados') {
    super(mensagem, { statusHttp: 422, codigo: 'VALIDACAO', campos });
  }
}

export class ErroNaoEncontrado extends ErroAplicacao {
  constructor(mensagem = 'Recurso não encontrado') {
    super(mensagem, { statusHttp: 404, codigo: 'NAO_ENCONTRADO' });
  }
}
