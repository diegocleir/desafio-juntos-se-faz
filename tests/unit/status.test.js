import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { STATUS, podeTransicionar, transicionar, ErroTransicaoInvalida } from '../../src/dominio/status.js';

describe('máquina de estados do pedido', () => {
  describe('transições válidas', () => {
    it('permite pendente -> aprovado', () => {
      assert.equal(transicionar(STATUS.pendente, STATUS.aprovado), STATUS.aprovado);
    });

    it('permite pendente -> recusado', () => {
      assert.equal(transicionar(STATUS.pendente, STATUS.recusado), STATUS.recusado);
    });

    it('permite pendente -> cancelado', () => {
      assert.equal(transicionar(STATUS.pendente, STATUS.cancelado), STATUS.cancelado);
    });

    it('permite aprovado -> estornado', () => {
      assert.equal(transicionar(STATUS.aprovado, STATUS.estornado), STATUS.estornado);
    });
  });

  describe('transições inválidas', () => {
    const casos = [
      ['pendente', 'estornado'],
      ['pendente', 'pendente'],
      ['aprovado', 'pendente'],
      ['aprovado', 'aprovado'],
      ['aprovado', 'recusado'],
      ['aprovado', 'cancelado'],
      ['recusado', 'aprovado'],
      ['recusado', 'pendente'],
      ['cancelado', 'aprovado'],
      ['estornado', 'pendente'],
    ];

    for (const [de, para] of casos) {
      it(`rejeita ${de} -> ${para}`, () => {
        assert.throws(() => transicionar(de, para), ErroTransicaoInvalida);
      });
    }

    it('rejeita status desconhecido', () => {
      assert.throws(() => transicionar('inventado', STATUS.aprovado), ErroTransicaoInvalida);
      assert.throws(() => transicionar(STATUS.pendente, 'inventado'), ErroTransicaoInvalida);
    });
  });

  describe('podeTransicionar', () => {
    it('retorna true para transição válida', () => {
      assert.equal(podeTransicionar(STATUS.pendente, STATUS.aprovado), true);
    });

    it('retorna false para transição inválida', () => {
      assert.equal(podeTransicionar(STATUS.aprovado, STATUS.cancelado), false);
    });

    it('retorna false para status desconhecido', () => {
      assert.equal(podeTransicionar('inventado', STATUS.aprovado), false);
    });
  });
});
