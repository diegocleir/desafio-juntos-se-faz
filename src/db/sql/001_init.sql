-- Catálogo, pedidos e seus itens. Dinheiro sempre em centavos (inteiro).

CREATE TABLE produtos (
  id serial PRIMARY KEY,
  nome text NOT NULL,
  descricao text NOT NULL DEFAULT '',
  preco_centavos integer NOT NULL CHECK (preco_centavos > 0),
  emoji text NOT NULL DEFAULT '🛍️',
  ativo boolean NOT NULL DEFAULT true,
  criado_em timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE pedidos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- código público mostrado ao cliente e usado nas URLs (não adivinhável)
  codigo uuid NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente', 'aprovado', 'recusado', 'cancelado', 'estornado')),
  cliente_nome text NOT NULL,
  cliente_email text NOT NULL,
  cliente_cpf char(11) NOT NULL,
  total_centavos integer NOT NULL CHECK (total_centavos > 0),
  moeda char(3) NOT NULL DEFAULT 'BRL',
  gateway_pagamento_id text NOT NULL,
  gateway_metodo text NOT NULL DEFAULT 'pix',
  pix_code text NOT NULL,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- nome e preço ficam congelados no item: o pedido não muda se o catálogo mudar
CREATE TABLE pedido_itens (
  id serial PRIMARY KEY,
  pedido_id uuid NOT NULL REFERENCES pedidos (id) ON DELETE CASCADE,
  produto_id integer REFERENCES produtos (id),
  nome text NOT NULL,
  quantidade integer NOT NULL CHECK (quantidade BETWEEN 1 AND 10),
  preco_unitario_centavos integer NOT NULL CHECK (preco_unitario_centavos > 0)
);

CREATE INDEX pedido_itens_pedido_idx ON pedido_itens (pedido_id);

INSERT INTO produtos (nome, descricao, preco_centavos, emoji) VALUES
  ('Café especial em grãos 250g', 'Torra média, notas de cacau e rapadura. Moído na hora, do jeito que você pedir.', 3990, '☕'),
  ('Mel silvestre 300g', 'Colhido no apiário da Serra, sem pasteurização. Cristaliza? É sinal de que é puro.', 2590, '🍯'),
  ('Queijo minas artesanal meia-cura', 'Fazenda Santa Rita. Cura de 15 dias, casca macia, interior cremoso.', 5490, '🧀'),
  ('Chocolate 70% com nibs 100g', 'Cacau de origem única do sul da Bahia. Pouco açúcar, muito caráter.', 1890, '🍫'),
  ('Bala de banana da vó (pct 12)', 'A receita de 1962, feita em tacho de cobre. Sem corante, sem pressa.', 1490, '🍬'),
  ('Vela de lavanda e alecrim', 'Cera vegetal, pavio de algodão. 30 horas de queima tranquila.', 3290, '🕯️');
