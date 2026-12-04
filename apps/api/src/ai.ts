/**
 * Fachada pública da IA.
 *
 * A implementação fica em `src/ai/`:
 * - `client.ts`: único ponto de acesso ao OpenRouter e log de uso;
 * - `prompts.ts`: todos os prompts e limites de contexto;
 * - `schemas.ts`: formatos de resposta;
 * - `decision.ts`, `knowledge.ts`, `settings.ts`: regras de negócio.
 *
 * Importe sempre deste arquivo para manter os chamadores desacoplados da estrutura interna.
 */
export * from './ai/index.js';
