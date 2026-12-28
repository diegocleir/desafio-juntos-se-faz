/**
 * Cliente do gateway de pagamentos Juntos Se Faz (staging).
 *
 * Docs: https://www.juntosefaz.com.br/gateway/docs
 * - REST/JSON com Bearer token
 * - staging sem persistência: as ações (approve/decline/...) apenas simulam
 *   a mudança de estado, sem conferir histórico
 * - limite de 120 req/min por IP
 */

import { paraReais } from '../util/dinheiro.js';

export class ErroGateway extends Error {
  constructor(mensagem, codigo, statusHttp = 502) {
    super(mensagem);
    this.name = this.constructor.name;
    this.codigo = codigo;
    this.statusHttp = statusHttp;
  }
}

export class ErroAutenticacaoGateway extends ErroGateway {
  constructor() {
    super(
      'O gateway de pagamento recusou as credenciais. Verifique GATEWAY_TOKEN.',
      'GATEWAY_AUTENTICACAO',
      502,
    );
  }
}

export class ErroLimiteRequisicoesGateway extends ErroGateway {
  constructor() {
    super('Limite de requisições do gateway atingido. Tente novamente em instantes.', 'GATEWAY_LIMITE', 429);
  }
}

export class ErroIndisponivelGateway extends ErroGateway {
  constructor(causa) {
    super(`Gateway de pagamento indisponível (${causa}). Tente novamente.`, 'GATEWAY_INDISPONIVEL', 503);
    this.causa = causa;
  }
}

/** Máximo de tentativas por chamada (1 + 1 retry em falha transitória). */
const TENTATIVAS = 2;

export class ClienteGatewayJuntos {
  /**
   * @param {{ baseUrl: string, token: string, fetchImpl?: typeof fetch,
   *   timeoutMs?: number, intervaloRetryMs?: number }} opcoes
   */
  constructor({ baseUrl, token, fetchImpl = globalThis.fetch, timeoutMs = 8000, intervaloRetryMs = 300 }) {
    if (!baseUrl) {
      throw new Error('ClienteGatewayJuntos: baseUrl é obrigatória');
    }
    if (!fetchImpl) {
      throw new Error('ClienteGatewayJuntos: fetch não disponível neste runtime');
    }
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.token = token;
    this.fetch = fetchImpl;
    this.timeoutMs = timeoutMs;
    this.intervaloRetryMs = intervaloRetryMs;
  }

  /**
   * Cria um pagamento PIX.
   * `simularStatus` ("approved" | "declined") força o resultado no staging —
   * recursos oficiais do ambiente de testes do gateway.
   */
  async criarPix({ valorCentavos, referencia, simularStatus }) {
    const corpo = {
      amount: paraReais(valorCentavos),
      currency: 'BRL',
      reference: referencia,
      method: 'pix',
    };
    if (simularStatus) {
      corpo.status = simularStatus;
    }
    return this.#normalizarPagamento(await this.#requisitar('POST', '/pix', corpo));
  }

  async consultar(id) {
    return this.#normalizarPagamento(await this.#requisitar('GET', this.#caminho(id)));
  }

  aprovar(id) {
    return this.#acao(id, 'approve');
  }

  recusar(id) {
    return this.#acao(id, 'decline');
  }

  cancelar(id) {
    return this.#acao(id, 'cancel');
  }

  estornar(id) {
    return this.#acao(id, 'refund');
  }

  #caminho(id, sufixo = '') {
    return `/pix/${encodeURIComponent(id)}${sufixo}`;
  }

  async #acao(id, acao) {
    return this.#normalizarPagamento(await this.#requisitar('POST', this.#caminho(id, `/${acao}`)));
  }

  /** Normaliza o payload do gateway (snake_case) para o formato interno (camelCase). */
  #normalizarPagamento(dados) {
    return {
      id: String(dados.id),
      status: dados.status,
      pixCode: dados.pix_code ?? dados.pixCode ?? null,
    };
  }

  async #requisitar(metodo, caminho, corpo = undefined) {
    let ultimoErro;

    for (let tentativa = 1; tentativa <= TENTATIVAS; tentativa++) {
      try {
        return await this.#umaRequisicao(metodo, caminho, corpo);
      } catch (erro) {
        ultimoErro = erro;
        // Erros definitivos não adiantam com retry
        if (erro instanceof ErroAutenticacaoGateway || erro instanceof ErroLimiteRequisicoesGateway) {
          throw erro;
        }
        if (tentativa < TENTATIVAS) {
          await new Promise((resolve) => setTimeout(resolve, this.intervaloRetryMs));
        }
      }
    }

    throw ultimoErro;
  }

  async #umaRequisicao(metodo, caminho, corpo) {
    let resposta;

    try {
      resposta = await this.fetch(`${this.baseUrl}${caminho}`, {
        method: metodo,
        headers: {
          authorization: `Bearer ${this.token}`,
          'content-type': 'application/json',
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (erro) {
      throw new ErroIndisponivelGateway(erro.message);
    }

    if (resposta.status === 401 || resposta.status === 403) {
      throw new ErroAutenticacaoGateway();
    }
    if (resposta.status === 429) {
      throw new ErroLimiteRequisicoesGateway();
    }
    if (!resposta.ok) {
      throw new ErroIndisponivelGateway(`HTTP ${resposta.status}`);
    }

    try {
      return await resposta.json();
    } catch (erro) {
      throw new ErroIndisponivelGateway(`resposta inválida: ${erro.message}`);
    }
  }
}
