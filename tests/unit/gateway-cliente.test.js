import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  ClienteGatewayJuntos,
  ErroAutenticacaoGateway,
  ErroLimiteRequisicoesGateway,
  ErroIndisponivelGateway,
} from '../../src/gateway/cliente.js';

function respostaJson(status, corpo) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function fetchDe(roteamento) {
  const chamadas = [];
  const fetch = async (url, init) => {
    chamadas.push({ url, init });
    return roteamento({ url, init }, chamadas.length);
  };
  return { fetch, chamadas };
}

const base = { baseUrl: 'https://staging.test/api/v1', token: 'tok_teste' };

describe('ClienteGatewayJuntos.criarPix', () => {
  it('chama POST /pix com bearer token e corpo em reais', async () => {
    const { fetch, chamadas } = fetchDe(() =>
      respostaJson(200, { id: 'pay_1', status: 'pending', pix_code: 'PIX123', simulated: true }),
    );
    const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch });

    const resultado = await cliente.criarPix({ valorCentavos: 3990, referencia: 'pedido-1' });

    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].url, 'https://staging.test/api/v1/pix');
    assert.equal(chamadas[0].init.method, 'POST');
    assert.equal(chamadas[0].init.headers.authorization, 'Bearer tok_teste');
    assert.equal(chamadas[0].init.headers['content-type'], 'application/json');

    const corpo = JSON.parse(chamadas[0].init.body);
    assert.equal(corpo.amount, 39.9);
    assert.equal(corpo.currency, 'BRL');
    assert.equal(corpo.reference, 'pedido-1');
    assert.equal(corpo.method, 'pix');
    assert.equal(corpo.status, undefined);

    assert.deepEqual(resultado, { id: 'pay_1', status: 'pending', pixCode: 'PIX123' });
  });

  it('passa status de simulação no corpo quando fornecido', async () => {
    const { fetch, chamadas } = fetchDe(() =>
      respostaJson(200, { id: 'pay_2', status: 'approved', pix_code: 'PIX999', simulated: true }),
    );
    const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch });

    const resultado = await cliente.criarPix({ valorCentavos: 1000, referencia: 'r', simularStatus: 'approved' });

    assert.equal(JSON.parse(chamadas[0].init.body).status, 'approved');
    assert.equal(resultado.status, 'approved');
  });

  it('lança erro de autenticação em 401', async () => {
    const { fetch } = fetchDe(() => respostaJson(401, { message: 'invalid token' }));
    const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch });

    await assert.rejects(() => cliente.criarPix({ valorCentavos: 100, referencia: 'r' }), ErroAutenticacaoGateway);
  });

  it('lança erro de limite em 429', async () => {
    const { fetch } = fetchDe(() => respostaJson(429, {}));
    const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch });

    await assert.rejects(() => cliente.criarPix({ valorCentavos: 100, referencia: 'r' }), ErroLimiteRequisicoesGateway);
  });

  it('tenta de novo uma vez diante de falha de rede e depois resolve', async () => {
    let falhou = false;
    const { fetch, chamadas } = fetchDe((_req, tentativa) => {
      if (tentativa === 1 && !falhou) {
        falhou = true;
        throw new TypeError('fetch failed');
      }
      return respostaJson(200, { id: 'pay_3', status: 'pending', pix_code: 'PIXOK', simulated: true });
    });
    const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch, intervaloRetryMs: 1 });

    const resultado = await cliente.criarPix({ valorCentavos: 100, referencia: 'r' });

    assert.equal(chamadas.length, 2);
    assert.equal(resultado.pixCode, 'PIXOK');
  });

  it('desiste após a segunda falha de rede', async () => {
    const { fetch, chamadas } = fetchDe(() => {
      throw new TypeError('fetch failed');
    });
    const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch, intervaloRetryMs: 1 });

    await assert.rejects(
      () => cliente.criarPix({ valorCentavos: 100, referencia: 'r' }),
      ErroIndisponivelGateway,
    );
    assert.equal(chamadas.length, 2);
  });

  it('passa um AbortSignal com timeout', async () => {
    const { fetch, chamadas } = fetchDe(() =>
      respostaJson(200, { id: 'p', status: 'pending', pix_code: 'X', simulated: true }),
    );
    const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch, timeoutMs: 4321 });

    await cliente.criarPix({ valorCentavos: 100, referencia: 'r' });

    assert.ok(chamadas[0].init.signal instanceof AbortSignal);
    assert.equal(chamadas[0].init.signal.aborted, false);
  });
});

describe('ClienteGatewayJuntos ações e consulta', () => {
  it('consultar chama GET /pix/:id', async () => {
    const { fetch, chamadas } = fetchDe(() =>
      respostaJson(200, { id: 'pay_1', status: 'approved', pix_code: 'PIX123' }),
    );
    const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch });

    const resultado = await cliente.consultar('pay_1');

    assert.equal(chamadas[0].url, 'https://staging.test/api/v1/pix/pay_1');
    assert.equal(chamadas[0].init.method, 'GET');
    assert.equal(resultado.status, 'approved');
  });

  for (const [metodo, rota] of [
    ['aprovar', 'approve'],
    ['recusar', 'decline'],
    ['cancelar', 'cancel'],
    ['estornar', 'refund'],
  ]) {
    it(`${metodo} chama POST /pix/:id/${rota}`, async () => {
      const { fetch, chamadas } = fetchDe(() =>
        respostaJson(200, { id: 'pay_1', status: 'mudou', pix_code: 'PIX123' }),
      );
      const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch });

      const resultado = await cliente[metodo]('pay_1');

      assert.equal(chamadas[0].url, `https://staging.test/api/v1/pix/pay_1/${rota}`);
      assert.equal(chamadas[0].init.method, 'POST');
      assert.equal(resultado.status, 'mudou');
    });
  }

  it('encodifica ids com caracteres especiais', async () => {
    const { fetch, chamadas } = fetchDe(() => respostaJson(200, { id: 'a/b', status: 'pending' }));
    const cliente = new ClienteGatewayJuntos({ ...base, fetchImpl: fetch });

    await cliente.consultar('a/b');

    assert.equal(chamadas[0].url, 'https://staging.test/api/v1/pix/a%2Fb');
  });
});
