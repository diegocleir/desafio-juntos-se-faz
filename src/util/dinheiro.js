/**
 * Conversões monetárias. Todo dinheiro circula internamente em centavos
 * (inteiros) para evitar erros de ponto flutuante.
 */

/**
 * Converte reais para centavos sem erro de float.
 * A conversão via string evita casos como 39.9 * 100 = 3989.9999... e
 * arredonda corretamente o caso clássico 1.005 → 101.
 */
export function paraCentavos(valor) {
  const numero = typeof valor === 'string' ? Number(valor) : valor;

  if (typeof numero !== 'number' || !Number.isFinite(numero)) {
    throw new TypeError(`Valor monetário inválido: ${valor}`);
  }

  const [inteiro = '0', fracao = ''] = String(numero).split('.');
  const tresDigitos = (fracao + '000').slice(0, 3);
  const milesimosDeCentavo = Number(inteiro || '0') * 1000 + Number(tresDigitos);

  return Math.round(milesimosDeCentavo / 10);
}

export function paraReais(centavos) {
  return centavos / 100;
}

export function formatarReais(centavos) {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
    .format(centavos / 100)
    .replace(/ /g, ' ');
}
