import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { cpfValido, limparCpf } from '../../src/util/cpf.js';

describe('limparCpf', () => {
  it('remove pontos e hífen', () => {
    assert.equal(limparCpf('529.982.247-25'), '52998224725');
  });

  it('aceita string já limpa', () => {
    assert.equal(limparCpf('52998224725'), '52998224725');
  });

  it('retorna string vazia para entrada não textual', () => {
    assert.equal(limparCpf(null), '');
    assert.equal(limparCpf(undefined), '');
  });
});

describe('cpfValido', () => {
  it('aceita CPF válido sem máscara', () => {
    assert.equal(cpfValido('52998224725'), true);
  });

  it('aceita CPF válido com máscara', () => {
    assert.equal(cpfValido('529.982.247-25'), true);
    assert.equal(cpfValido('123.456.789-09'), true);
  });

  it('rejeita dígitos repetidos', () => {
    assert.equal(cpfValido('111.111.111-11'), false);
    assert.equal(cpfValido('00000000000'), false);
  });

  it('rejeita dígito verificador incorreto', () => {
    assert.equal(cpfValido('529.982.247-24'), false);
    assert.equal(cpfValido('123.456.789-00'), false);
  });

  it('rejeita tamanho incorreto', () => {
    assert.equal(cpfValido('5299822472'), false);
    assert.equal(cpfValido('529982247250'), false);
  });

  it('rejeita letras e vazio', () => {
    assert.equal(cpfValido('abcdefghijk'), false);
    assert.equal(cpfValido(''), false);
    assert.equal(cpfValido(null), false);
  });
});
