import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { GatewayMock } from '../../src/gateway/mock.js';
import { ErroNaoEncontrado } from '../../src/http/erros.js';

describe('GatewayMock', () => {
  it('cria pagamento pendente por padrão, com pix_code e id únicos', async () => {
    const mock = new GatewayMock();

    const a = await mock.criarPix({ valorCentavos: 1000, referencia: 'ped-1' });
    const b = await mock.criarPix({ valorCentavos: 2000, referencia: 'ped-2' });

    assert.equal(a.status, 'pending');
    assert.ok(a.pixCode.length > 0);
    assert.notEqual(a.id, b.id);
  });

  it('honra o status de simulação na criação', async () => {
    const mock = new GatewayMock();

    const pagamento = await mock.criarPix({ valorCentavos: 1000, referencia: 'r', simularStatus: 'approved' });

    assert.equal(pagamento.status, 'approved');
  });

  it('aplicam ações que mudam o estado consultado depois', async () => {
    const mock = new GatewayMock();
    const { id } = await mock.criarPix({ valorCentavos: 1000, referencia: 'r' });

    const aprovado = await mock.aprovar(id);
    assert.equal(aprovado.status, 'approved');

    const consultado = await mock.consultar(id);
    assert.equal(consultado.status, 'approved');
    assert.equal(consultado.pixCode.length > 0, true);
  });

  it('rejeita ação em pagamento inexistente', async () => {
    const mock = new GatewayMock();

    await assert.rejects(() => mock.aprovar('nao-existe'), ErroNaoEncontrado);
    await assert.rejects(() => mock.consultar('inexistente'), ErroNaoEncontrado);
  });

  for (const [metodo, status] of [
    ['recusar', 'declined'],
    ['cancelar', 'cancelled'],
    ['estornar', 'refunded'],
  ]) {
    it(`${metodo} marca o pagamento como ${status}`, async () => {
      const mock = new GatewayMock();
      const { id } = await mock.criarPix({ valorCentavos: 500, referencia: 'r' });

      const resultado = await mock[metodo](id);

      assert.equal(resultado.status, status);
    });
  }
});
