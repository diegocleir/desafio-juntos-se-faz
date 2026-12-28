import pg from 'pg';

/** Pool compartilhado de conexões com o PostgreSQL. */
export function criarPool(databaseUrl) {
  return new pg.Pool({
    connectionString: databaseUrl,
    max: 10,
    idleTimeoutMillis: 30_000,
  });
}
