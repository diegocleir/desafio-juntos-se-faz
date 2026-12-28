/**
 * Fábrica da aplicação Express. Recebe as dependências prontas para permitir
 * testes de integração com repositórios/gateway falsos, sem subir servidor.
 */

import { fileURLToPath } from 'node:url';

import express from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';

import { rotasApi } from './http/rotas/api.js';
import { rotasPaginas } from './http/rotas/paginas.js';
import { api404, middlewareErros } from './http/middlewares/erros.js';
import { formatarReais } from './util/dinheiro.js';

const CAMINHO_VIEWS = fileURLToPath(new URL('../views', import.meta.url));
const CAMINHO_PUBLICO = fileURLToPath(new URL('../public', import.meta.url));

export function criarApp({ configuracao, servicoPedidos }) {
  const app = express();

  app.disable('x-powered-by');
  app.set('view engine', 'ejs');
  app.set('views', CAMINHO_VIEWS);
  app.locals.formatarReais = formatarReais;

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", 'https://fonts.googleapis.com'],
          fontSrc: ["'self'", 'https://fonts.gstatic.com'],
          imgSrc: ["'self'", 'data:'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
          frameAncestors: ["'self'"],
        },
      },
    }),
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: true, limit: '100kb' }));
  app.use(express.static(CAMINHO_PUBLICO, { maxAge: '1h', index: false }));

  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  const limiteApi = rateLimit({
    windowMs: 60_000,
    limit: configuracao.limiteRequisicoesPorMinuto ?? 60,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({
        erro: { codigo: 'LIMITE_EXCEDIDO', mensagem: 'Muitas requisições. Aguarde um instante e tente de novo.' },
      }),
  });

  app.use('/api', limiteApi, rotasApi({ configuracao, servicoPedidos }));
  app.use('/api', api404);

  app.use('/', rotasPaginas({ configuracao, servicoPedidos }));

  app.use((req, res) => res.status(404).render('404', { titulo: 'Página não encontrada' }));

  app.use(middlewareErros);

  return app;
}
