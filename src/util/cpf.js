/** Validação de CPF (dígitos verificadores módulo 11). */

export function limparCpf(valor) {
  if (typeof valor !== 'string') {
    return '';
  }
  return valor.replace(/\D/g, '');
}

export function cpfValido(valor) {
  const digitos = limparCpf(valor);

  if (digitos.length !== 11) {
    return false;
  }

  // Sequências com todos os dígitos iguais passam no módulo 11, mas são inválidas
  if (/^(\d)\1{10}$/.test(digitos)) {
    return false;
  }

  const soma = (tamanho) => {
    let total = 0;
    for (let i = 0; i < tamanho; i++) {
      total += Number(digitos[i]) * (tamanho + 1 - i);
    }
    return total;
  };

  const digitoVerificador = (tamanho) => {
    const resto = (soma(tamanho) * 10) % 11;
    return resto === 10 ? 0 : resto;
  };

  if (digitoVerificador(9) !== Number(digitos[9])) {
    return false;
  }

  return digitoVerificador(10) === Number(digitos[10]);
}
