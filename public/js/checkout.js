/**
 * Checkout: envia o pedido via fetch para /api/pedidos, com estados de
 * carregamento e erros por campo. Sem JS, o formulário funciona via POST
 * tradicional (fallback server-rendered em /checkout).
 */
(() => {
  const form = document.getElementById('form-checkout');
  if (!form) {
    return;
  }

  const botao = document.getElementById('botao-comprar');
  const erroGeral = document.getElementById('erro-geral');
  const campoQuantidade = document.getElementById('campo-quantidade');
  const totalEl = document.getElementById('total-checkout');
  const precoCentavos = Number(form.dataset.precoCentavos);

  const formatar = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

  campoQuantidade?.addEventListener('input', () => {
    const quantidade = Math.min(Math.max(Number(campoQuantidade.value) || 1, 1), 10);
    if (totalEl) {
      totalEl.textContent = formatar.format((precoCentavos * quantidade) / 100);
    }
  });

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    limparErros();
    botao.disabled = true;
    botao.textContent = 'Gerando cobrança…';

    const dados = new FormData(form);
    const corpo = {
      cliente: {
        nome: dados.get('cliente[nome]'),
        email: dados.get('cliente[email]'),
        cpf: dados.get('cliente[cpf]'),
      },
      itens: [
        {
          produtoId: Number(dados.get('itens[0][produtoId]')),
          quantidade: Number(dados.get('itens[0][quantidade]')),
        },
      ],
    };

    try {
      const resposta = await fetch('/api/pedidos', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(corpo),
      });
      const json = await resposta.json();

      if (resposta.status === 201) {
        window.location.assign(`/pedidos/${json.codigo}`);
        return;
      }

      if (resposta.status === 422 && json.erro?.campos) {
        mostrarErros(json.erro.campos);
      } else {
        mostrarErroGeral(json.erro?.mensagem ?? 'Não foi possível criar o pedido.');
      }
    } catch {
      mostrarErroGeral('Falha de conexão. Verifique sua internet e tente de novo.');
    } finally {
      botao.disabled = false;
      botao.textContent = 'Gerar cobrança PIX';
    }
  });

  function limparErros() {
    erroGeral.hidden = true;
    document.querySelectorAll('.campo-erro').forEach((el) => {
      el.textContent = '';
    });
  }

  function mostrarErros(campos) {
    for (const [campo, mensagem] of Object.entries(campos)) {
      const el = document.querySelector(`.campo-erro[data-campo="${campo}"]`);
      if (el) {
        el.textContent = mensagem;
      } else {
        mostrarErroGeral(mensagem);
      }
    }
    const primeiro = document.querySelector('.campo-erro:not(:empty)');
    primeiro?.closest('.campo')?.querySelector('input')?.focus();
  }

  function mostrarErroGeral(mensagem) {
    erroGeral.textContent = mensagem;
    erroGeral.hidden = false;
    erroGeral.scrollIntoView({ block: 'nearest' });
  }
})();
