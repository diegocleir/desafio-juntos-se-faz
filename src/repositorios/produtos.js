/**
 * Acesso à tabela de produtos via pg. Devolve objetos do domínio
 * (camelCase); SQL com parâmetros $1..$n, nunca interpolação de string.
 */

function mapearProduto(row) {
  return {
    id: row.id,
    nome: row.nome,
    descricao: row.descricao,
    precoCentavos: row.preco_centavos,
    emoji: row.emoji,
    ativo: row.ativo,
  };
}

export class RepoProdutosPg {
  constructor(pool) {
    this.pool = pool;
  }

  async listarAtivos() {
    const { rows } = await this.pool.query(
      'SELECT id, nome, descricao, preco_centavos, emoji, ativo FROM produtos WHERE ativo ORDER BY nome',
    );
    return rows.map(mapearProduto);
  }

  async buscarPorId(id) {
    const { rows } = await this.pool.query(
      'SELECT id, nome, descricao, preco_centavos, emoji, ativo FROM produtos WHERE id = $1',
      [id],
    );
    return rows[0] ? mapearProduto(rows[0]) : null;
  }

  async buscarPorIds(ids) {
    const { rows } = await this.pool.query(
      'SELECT id, nome, descricao, preco_centavos, emoji, ativo FROM produtos WHERE id = ANY($1::int[])',
      [ids],
    );
    return rows.map(mapearProduto);
  }
}
