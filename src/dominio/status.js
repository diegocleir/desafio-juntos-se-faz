/**
 * Máquina de estados do pedido.
 *
 * pendente  ──> aprovado ──> estornado
 * pendente  ──> recusado
 * pendente  ──> cancelado
 *
 * Em staging o gateway não é consultado em tempo real: somos a fonte da
 * verdade do estado, e as transições externas chegam pelos endpoints de
 * ação (approve/decline/cancel/refund).
 */

export const STATUS = Object.freeze({
  pendente: 'pendente',
  aprovado: 'aprovado',
  recusado: 'recusado',
  cancelado: 'cancelado',
  estornado: 'estornado',
});

const TRANSICOES = Object.freeze({
  [STATUS.pendente]: new Set([STATUS.aprovado, STATUS.recusado, STATUS.cancelado]),
  [STATUS.aprovado]: new Set([STATUS.estornado]),
  [STATUS.recusado]: new Set(),
  [STATUS.cancelado]: new Set(),
  [STATUS.estornado]: new Set(),
});

export class ErroTransicaoInvalida extends Error {
  constructor(de, para) {
    super(`Transição de status inválida: "${de}" → "${para}"`);
    this.name = 'ErroTransicaoInvalida';
    this.statusHttp = 409;
    this.codigo = 'TRANSICAO_INVALIDA';
  }
}

export function podeTransicionar(de, para) {
  return Boolean(TRANSICOES[de]?.has(para));
}

/** Valida a transição e devolve o status de destino; lança ErroTransicaoInvalida se inválida. */
export function transicionar(de, para) {
  if (!podeTransicionar(de, para)) {
    throw new ErroTransicaoInvalida(de, para);
  }
  return para;
}
