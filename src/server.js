/**
 * Bootstrap: lê configuração do ambiente, sobe migrações, monta as
 * dependências (injeção) e inicia o servidor com desligamento gracioso.
 */

import { criarApp } from './app.js';
import { carregarConfiguracao } from './config.js';
import { criarPool } from './db/pool.js';
import { migrar } from './db/migrar.js';
import { ClienteGatewayJuntos } from './gateway/cliente.js';
import { GatewayMock } from './gateway/mock.js';
import { RepoPedidosPg } from './repositorios/pedidos.js';
import { RepoProdutosPg } from './repositorios/produtos.js';
import { ServicoPedidos } from './servicos/pedidos.js';

const configuracao = carregarConfiguracao();

const pool = criarPool(configuracao.databaseUrl);
await migrar(pool);

const gateway =
  configuracao.gatewayModo === 'mock'
    ? new GatewayMock()
    : new ClienteGatewayJuntos({
        baseUrl: configuracao.gatewayBaseUrl,
        token: configuracao.gatewayToken,
      });

const servicoPedidos = new ServicoPedidos({
  repoProdutos: new RepoProdutosPg(pool),
  repoPedidos: new RepoPedidosPg(pool),
  gateway,
});

const app = criarApp({ configuracao, servicoPedidos });

const servidor = app.listen(configuracao.porta, () => {
  console.info(
    `Empório Juntos no ar: http://localhost:${configuracao.porta} ` +
      `(gateway: ${configuracao.gatewayModo}, simulação: ${configuracao.simulacaoAtiva ? 'ativa' : 'desligada'})`,
  );
});

for (const sinal of ['SIGINT', 'SIGTERM']) {
  process.on(sinal, () => {
    console.info(`\n${sinal} recebido — encerrando…`);
    servidor.close(async () => {
      await pool.end();
      process.exit(0);
    });
  });
}
