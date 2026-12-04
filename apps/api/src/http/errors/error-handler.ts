import type { FastifyInstance } from 'fastify';
import { z } from 'zod';

/** Traduz erros de validação, negócio e integrações para o contrato HTTP da API. */
export function registerErrorHandler(app: FastifyInstance) {
  app.setErrorHandler((error, req, reply) => {
    req.log.error(error);
    const err = error as Error & { statusCode?: number };
    const upstream = /^(WAHA|OpenRouter|Resposta estruturada)/.test(err.message);
    const limited = /^(WAHA|OpenRouter) 429/.test(err.message);
    const input = /^(Modelo|Comandos|Configure|Chat|Mensagem|Tópico|Categoria|Chave)/.test(
      err.message,
    );
    if (limited) reply.header('Retry-After', '3');
    reply
      .code(
        error instanceof z.ZodError || input
          ? 400
          : limited
            ? 429
            : upstream
              ? err.statusCode || 502
              : err.statusCode || 500,
      )
      .send({
        error:
          error instanceof z.ZodError
            ? 'Dados inválidos'
            : limited
              ? 'Serviço externo ocupado. Aguarde alguns segundos.'
              : upstream
                ? err.message.startsWith('Resposta estruturada') ||
                  err.message.startsWith('OpenRouter demorou')
                  ? err.message
                  : 'Serviço externo indisponível'
                : input || (err.statusCode && err.statusCode < 500)
                  ? err.message
                  : 'Erro interno',
      });
  });
}
