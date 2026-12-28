import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { paraCentavos, paraReais, formatarReais } from '../../src/util/dinheiro.js';

describe('paraCentavos', () => {
  it('converte valores inteiros', () => {
    assert.equal(paraCentavos(39), 3900);
  });

  it('converte decimais sem erro de ponto flutuante (39.9 * 100 !== 3990 em float)', () => {
    assert.equal(paraCentavos(39.9), 3990);
  });

  it('arredonda corretamente o caso clássico 1.005', () => {
    assert.equal(paraCentavos(1.005), 101);
  });

  it('rejeita valores inválidos', () => {
    assert.throws(() => paraCentavos('abc'));
    assert.throws(() => paraCentavos(Number.NaN));
  });

  it('aceita string numérica', () => {
    assert.equal(paraCentavos('39.90'), 3990);
  });
});

describe('paraReais', () => {
  it('converte centavos para número decimal', () => {
    assert.equal(paraReais(3990), 39.9);
    assert.equal(paraReais(0), 0);
  });
});

describe('formatarReais', () => {
  it('formata em Real brasileiro', () => {
    assert.equal(formatarReais(3990), 'R$ 39,90');
  });

  it('formata milhares', () => {
    assert.equal(formatarReais(123456), 'R$ 1.234,56');
  });
});
