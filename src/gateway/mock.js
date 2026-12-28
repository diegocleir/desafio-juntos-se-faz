/**
 * Gateway falso em memória, com a mesma interface de ClienteGatewayJuntos.
 *
 * Permite rodar e desenvolver a loja sem conta no gateway real
 * (GATEWAY_MODO=mock). Fala o vocabulário do gateway real: statuses em
 * inglês, campos snake_case na borda, pix_code gerado localmente.
 */

import { ErroNaoEncontrado } from '../http/erros.js';

export class GatewayMock {
  #pagamentos = new Map();
  #sequencia = 0;

  async criarPix({ valorCentavos, referencia, simularStatus }) {
    this.#sequencia += 1;
    const id = `pix_mock_${this.#sequencia}`;
    const pagamento = {
      id,
      status: simularStatus ?? 'pending',
      pix_code: `00026MOCK|${referencia}|${valorCentavos}`,
    };
    this.#pagamentos.set(id, pagamento);
    return this.#expor(pagamento);
  }

  async consultar(id) {
    return this.#expor(this.#buscar(id));
  }

  aprovar(id) {
    return this.#acao(id, 'approved');
  }

  recusar(id) {
    return this.#acao(id, 'declined');
  }

  cancelar(id) {
    return this.#acao(id, 'cancelled');
  }

  estornar(id) {
    return this.#acao(id, 'refunded');
  }

  #buscar(id) {
    const pagamento = this.#pagamentos.get(id);
    if (!pagamento) {
      throw new ErroNaoEncontrado(`Pagamento "${id}" não existe no gateway (mock)`);
    }
    return pagamento;
  }

  async #acao(id, status) {
    const pagamento = this.#buscar(id);
    pagamento.status = status;
    return this.#expor(pagamento);
  }

  #expor(pagamento) {
    return { id: pagamento.id, status: pagamento.status, pixCode: pagamento.pix_code };
  }
}
