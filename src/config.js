/**
 * Configuração da aplicação, lida exclusivamente de variáveis de ambiente
 * (nenhum segredo no código — o token do gateway só existe no .env / container).
 */

const URL_BASE_GATEWAY_PADRAO = 'https://www.juntosefaz.com.br/gateway/api/v1';

/**
 * @param {NodeJS.ProcessEnv} [env]
 */
export function carregarConfiguracao(env = process.env) {
  const databaseUrl = env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL é obrigatória (veja .env.example)');
  }

  const gatewayToken = env.GATEWAY_TOKEN?.trim() ?? '';

  const gatewayModo = env.GATEWAY_MODO?.trim() || (gatewayToken ? 'real' : 'mock');
  if (!['mock', 'real'].includes(gatewayModo)) {
    throw new Error(`GATEWAY_MODO inválido: "${gatewayModo}". Use "mock" ou "real".`);
  }
  if (gatewayModo === 'real' && gatewayToken.length === 0) {
    throw new Error('GATEWAY_TOKEN é obrigatório quando GATEWAY_MODO=real. Gere um em https://www.juntosefaz.com.br/gateway');
  }

  return Object.freeze({
    ambiente: env.NODE_ENV ?? 'development',
    porta: Number(env.PORT ?? 3000),
    databaseUrl,
    gatewayBaseUrl: env.GATEWAY_BASE_URL?.trim() || URL_BASE_GATEWAY_PADRAO,
    gatewayToken,
    gatewayModo,
    simulacaoAtiva: env.SIMULACAO_ATIVA !== 'false',
    limiteRequisicoesPorMinuto: Number(env.LIMITE_API ?? 60),
  });
}
