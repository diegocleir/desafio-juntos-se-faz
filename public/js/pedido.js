/**
 * Acompanhamento do pedido: botão "copiar" do PIX e polling do status
 * enquanto o pedido está pendente (útil quando o pagamento é confirmado
 * por outro canal/app do banco).
 */
(() => {
  const container = document.querySelector('.pedido[data-codigo]');
  if (!container) {
    return;
  }

  // --- copiar código PIX ---
  const botaoCopiar = document.getElementById('botao-copiar');
  const campoCodigo = document.getElementById('pix-codigo');
  const statusCopiar = document.getElementById('copiar-status');

  botaoCopiar?.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(campoCodigo.value);
      statusCopiar.textContent = 'Código copiado! Cole no app do seu banco.';
    } catch {
      campoCodigo.select();
      statusCopiar.textContent = 'Não consegui copiar sozinho — selecione e copie manualmente.';
    }
  });

  // --- polling do status enquanto pendente ---
  if (container.dataset.status !== 'pendente') {
    return;
  }

  const codigo = container.dataset.codigo;

  const timer = setInterval(async () => {
    try {
      const resposta = await fetch(`/api/pedidos/${codigo}`);
      if (!resposta.ok) {
        return;
      }
      const pedido = await resposta.json();
      if (pedido.status !== 'pendente') {
        clearInterval(timer);
        window.location.reload();
      }
    } catch {
      // rede instável: tenta de novo no próximo ciclo
    }
  }, 6000);
})();
