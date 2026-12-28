import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { carregarConfiguracao } from '../../src/config.js';

const BASE = { DATABASE_URL: 'postgres://loja:loja@localhost:5432/loja' };

describe('carregarConfiguracao', () => {
  it('usa gateway mock por padrão quando não há token', () => {
    const config = carregarConfiguracao(BASE);

    assert.equal(config.gatewayModo, 'mock');
    assert.equal(config.gatewayBaseUrl, 'https://www.juntosefaz.com.br/gateway/api/v1');
    assert.equal(config.porta, 3000);
    assert.equal(config.simulacaoAtiva, true);
  });

  it('usa gateway real por padrão quando há token', () => {
    const config = carregarConfiguracao({ ...BASE, GATEWAY_TOKEN: 'tok' });

    assert.equal(config.gatewayModo, 'real');
    assert.equal(config.gatewayToken, 'tok');
  });

  it('exige token quando GATEWAY_MODO=real', () => {
    assert.throws(() => carregarConfiguracao({ ...BASE, GATEWAY_MODO: 'real' }), /GATEWAY_TOKEN/);
  });

  it('exige DATABASE_URL', () => {
    assert.throws(() => carregarConfiguracao({}), /DATABASE_URL/);
  });

  it('rejeita modo de gateway desconhecido', () => {
    assert.throws(() => carregarConfiguracao({ ...BASE, GATEWAY_MODO: 'turbofake' }), /GATEWAY_MODO/);
  });

  it('SIMULACAO_ATIVA=false desativa a simulação', () => {
    const config = carregarConfiguracao({ ...BASE, SIMULACAO_ATIVA: 'false' });

    assert.equal(config.simulacaoAtiva, false);
  });
});
