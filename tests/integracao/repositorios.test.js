/**
 * Teste dos repositórios contra um PostgreSQL real. Só roda quando
 * TEST_DATABASE_URL está definida (ex.: `docker compose up -d db` e
 * TEST_DATABASE_URL=postgres://loja:loja@localhost:5432/loja npm test).
 */

import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

import { criarPool } from '../../src/db/pool.js';
import { migrar } from '../../src/db/migrar.js';
import { RepoPedidosPg } from '../../src/repositorios/pedidos.js';
import { RepoProdutosPg } from '../../src/repositorios/produtos.js';

const URL_TESTE = process.env.TEST_DATABASE_URL;

describe('repositórios com PostgreSQL real', { skip: !URL_TESTE && 'TEST_DATABASE_URL não definida' }, () => {
  let pool;
  let produtos;
  let pedidos;
  const idsCriados = [];

  before(async () => {
    pool = criarPool(URL_TESTE);
    await migrar(pool);
    produtos = new RepoProdutosPg(pool);
    pedidos = new RepoPedidosPg(pool);
  });

  after(async () => {
    for (const id of idsCriados) {
      await pool.query('DELETE FROM pedidos WHERE id = $1', [id]);
    }
    await pool.end();
  });

  it('lista os produtos do seed', async () => {
    const lista = await produtos.listarAtivos();

    assert.ok(lista.length >= 6, `esperava ao menos 6 produtos, vieram ${lista.length}`);
    assert.ok(lista.every((p) => p.precoCentavos > 0));
  });

  it('cria pedido com itens e recupera pelo código público', async () => {
    const [cafe] = await produtos.buscarPorIds([1]);

    const criado = await pedidos.criar({
      codigo: randomUUID(),
      status: 'pendente',
      clienteNome: 'Teste Integração',
      clienteEmail: 'teste@exemplo.com',
      clienteCpf: '52998224725',
      totalCentavos: cafe.precoCentavos * 2,
      moeda: 'BRL',
      gatewayPagamentoId: 'pay_teste',
      gatewayMetodo: 'pix',
      pixCode: 'PIX-TESTE',
      itens: [{ produtoId: cafe.id, nome: cafe.nome, quantidade: 2, precoUnitarioCentavos: cafe.precoCentavos }],
    });
    idsCriados.push(criado.id);

    const encontrado = await pedidos.buscarPorCodigo(criado.codigo);

    assert.equal(encontrado.status, 'pendente');
    assert.equal(encontrado.totalCentavos, cafe.precoCentavos * 2);
    assert.equal(encontrado.itens.length, 1);
    assert.equal(encontrado.itens[0].subtotalCentavos, cafe.precoCentavos * 2);
    assert.ok(encontrado.criadoEm instanceof Date);
  });

  it('atualiza o status e carimba atualizado_em', async () => {
    const criado = await pedidos.criar({
      codigo: randomUUID(),
      status: 'pendente',
      clienteNome: 'Teste Status',
      clienteEmail: 'status@exemplo.com',
      clienteCpf: '12345678909',
      totalCentavos: 1000,
      moeda: 'BRL',
      gatewayPagamentoId: 'pay_teste_2',
      gatewayMetodo: 'pix',
      pixCode: 'PIX-TESTE-2',
      itens: [{ produtoId: 1, nome: 'Café', quantidade: 1, precoUnitarioCentavos: 1000 }],
    });
    idsCriados.push(criado.id);

    const atualizado = await pedidos.atualizarStatus(criado.id, 'aprovado');

    assert.equal(atualizado.status, 'aprovado');
    assert.ok(atualizado.atualizadoEm >= atualizado.criadoEm);
  });

  it('devolve null para código inexistente', async () => {
    assert.equal(await pedidos.buscarPorCodigo(randomUUID()), null);
  });
});
