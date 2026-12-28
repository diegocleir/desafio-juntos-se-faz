/**
 * Migrador mínimo: aplica os arquivos de sql/ em ordem, guardando o que já
 * rodou em _migracoes. Um advisory lock evita corrida entre instâncias.
 */

import { readdir, readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const DIRETORIO_SQL = fileURLToPath(new URL('./sql', import.meta.url));
const CHAVE_LOCK = 20261228;

export async function migrar(pool) {
  const cliente = await pool.connect();

  try {
    await cliente.query('SELECT pg_advisory_lock($1)', [CHAVE_LOCK]);

    await cliente.query(`
      CREATE TABLE IF NOT EXISTS _migracoes (
        nome text PRIMARY KEY,
        aplicada_em timestamptz NOT NULL DEFAULT now()
      )
    `);

    const { rows } = await cliente.query('SELECT nome FROM _migracoes');
    const aplicadas = new Set(rows.map((row) => row.nome));

    const arquivos = (await readdir(DIRETORIO_SQL)).filter((nome) => nome.endsWith('.sql')).sort();

    for (const arquivo of arquivos) {
      if (aplicadas.has(arquivo)) {
        continue;
      }

      const sql = await readFile(new URL(`./sql/${arquivo}`, import.meta.url), 'utf8');

      await cliente.query('BEGIN');
      try {
        await cliente.query(sql);
        await cliente.query('INSERT INTO _migracoes (nome) VALUES ($1)', [arquivo]);
        await cliente.query('COMMIT');
        console.info(`[migracoes] aplicada: ${arquivo}`);
      } catch (erro) {
        await cliente.query('ROLLBACK');
        throw new Error(`Falha na migração ${arquivo}: ${erro.message}`);
      }
    }
  } finally {
    await cliente.query('SELECT pg_advisory_unlock($1)', [CHAVE_LOCK]).catch(() => {});
    cliente.release();
  }
}

// Execução direta: `node src/db/migrar.js`
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { criarPool } = await import('./pool.js');
  const pool = criarPool(process.env.DATABASE_URL ?? 'postgres://loja:loja@localhost:5432/loja');
  await migrar(pool);
  await pool.end();
}
