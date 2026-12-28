/**
 * Serialização de recursos para a API. Decide exatamente o que sai pela
 * rede — dados sensíveis do cliente (e-mail, CPF) nunca atravessam.
 */

export function produtoParaJson(produto) {
  return {
    id: produto.id,
    nome: produto.nome,
    descricao: produto.descricao,
    precoCentavos: produto.precoCentavos,
    emoji: produto.emoji,
  };
}

/**
 * @param {object} pedido Pedido do domínio
 * @param {{ qrCodeDataUrl?: string }} [extras] QR Code (base64) quando recém-criado
 */
export function pedidoParaJson(pedido, { qrCodeDataUrl } = {}) {
  const json = {
    codigo: pedido.codigo,
    status: pedido.status,
    totalCentavos: pedido.totalCentavos,
    moeda: pedido.moeda,
    criadoEm: pedido.criadoEm instanceof Date ? pedido.criadoEm.toISOString() : (pedido.criadoEm ?? null),
    clienteNome: pedido.clienteNome,
    itens: pedido.itens.map((item) => ({
      nome: item.nome,
      quantidade: item.quantidade,
      precoUnitarioCentavos: item.precoUnitarioCentavos,
      subtotalCentavos: item.subtotalCentavos,
    })),
  };

  if (pedido.pixCode && (pedido.status === 'pendente' || qrCodeDataUrl)) {
    json.pix = { codigo: pedido.pixCode, ...(qrCodeDataUrl ? { qrCodeDataUrl } : {}) };
  }

  return json;
}
