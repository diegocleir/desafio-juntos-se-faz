/**
 * Acesso a pedidos + itens via pg. Criação é transacional: o pedido só
 * existe completo, nunca pela metade.
 */

function mapearPedido(row, itens = []) {
  return {
    id: row.id,
    codigo: row.codigo,
    status: row.status,
    clienteNome: row.cliente_nome,
    clienteEmail: row.cliente_email,
    clienteCpf: row.cliente_cpf,
    totalCentavos: row.total_centavos,
    moeda: row.moeda,
    gatewayPagamentoId: row.gateway_pagamento_id,
    gatewayMetodo: row.gateway_metodo,
    pixCode: row.pix_code,
    criadoEm: row.criado_em,
    atualizadoEm: row.atualizado_em,
    itens,
  };
}

function mapearItem(row) {
  return {
    produtoId: row.produto_id,
    nome: row.nome,
    quantidade: row.quantidade,
    precoUnitarioCentavos: row.preco_unitario_centavos,
    subtotalCentavos: row.preco_unitario_centavos * row.quantidade,
  };
}

export class RepoPedidosPg {
  constructor(pool) {
    this.pool = pool;
  }

  /** @param {object} pedido Pedido do domínio com `itens` */
  async criar(pedido) {
    const cliente = await this.pool.connect();

    try {
      await cliente.query('BEGIN');

      const { rows } = await cliente.query(
        `INSERT INTO pedidos
           (codigo, status, cliente_nome, cliente_email, cliente_cpf,
            total_centavos, moeda, gateway_pagamento_id, gateway_metodo, pix_code)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
         RETURNING *`,
        [
          pedido.codigo,
          pedido.status,
          pedido.clienteNome,
          pedido.clienteEmail,
          pedido.clienteCpf,
          pedido.totalCentavos,
          pedido.moeda,
          pedido.gatewayPagamentoId,
          pedido.gatewayMetodo,
          pedido.pixCode,
        ],
      );

      const pedidoId = rows[0].id;

      for (const item of pedido.itens) {
        await cliente.query(
          `INSERT INTO pedido_itens (pedido_id, produto_id, nome, quantidade, preco_unitario_centavos)
           VALUES ($1, $2, $3, $4, $5)`,
          [pedidoId, item.produtoId, item.nome, item.quantidade, item.precoUnitarioCentavos],
        );
      }

      await cliente.query('COMMIT');
      return mapearPedido(rows[0], pedido.itens);
    } catch (erro) {
      await cliente.query('ROLLBACK');
      throw erro;
    } finally {
      cliente.release();
    }
  }

  async buscarPorCodigo(codigo) {
    const { rows } = await this.pool.query('SELECT * FROM pedidos WHERE codigo = $1', [codigo]);
    if (rows.length === 0) {
      return null;
    }

    const itens = await this.pool.query(
      'SELECT * FROM pedido_itens WHERE pedido_id = $1 ORDER BY id',
      [rows[0].id],
    );

    return mapearPedido(rows[0], itens.rows.map(mapearItem));
  }

  async atualizarStatus(id, status) {
    const { rows } = await this.pool.query(
      'UPDATE pedidos SET status = $2, atualizado_em = now() WHERE id = $1 RETURNING *',
      [id, status],
    );
    if (rows.length === 0) {
      return null;
    }

    const itens = await this.pool.query(
      'SELECT * FROM pedido_itens WHERE pedido_id = $1 ORDER BY id',
      [id],
    );

    return mapearPedido(rows[0], itens.rows.map(mapearItem));
  }
}
