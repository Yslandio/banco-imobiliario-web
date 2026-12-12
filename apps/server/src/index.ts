import { Server } from 'colyseus';
import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GameRoom } from './GameRoom';

/**
 * Servidor do modo online (etapa 6 do PLANO.md).
 *
 * - Colyseus autoritativo: o engine roda só aqui; o client recebe o state
 *   espelhado (schema) + eventos JSON para a fila de animação.
 * - Salas via código curto (joinById); 2–4 jogadores (humanos ou bots).
 * - Também serve o build do cliente web (apps/web/dist): uma única porta passa a
 *   entregar interface + servidor, então um só túnel (ex.: `ngrok http 2567`)
 *   alcança o jogo inteiro — os amigos abrem o link e conectam sozinhos.
 */

const PORT = Number(process.env.PORT ?? 2567);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
/** Pasta do build do cliente web (sobrescrevível via WEB_DIST). */
const WEB_DIST = process.env.WEB_DIST ?? path.resolve(__dirname, '../../web/dist');

async function main(): Promise<void> {
  const server = new Server({
    express: (app) => {
      // Health check simples (útil para smoke tests / monitor).
      app.get('/health', (_req, res) => {
        res.json({ ok: true, game: 'banco-imobiliario' });
      });
      // Cliente web (build) como estático — UI e servidor na mesma porta.
      app.use(express.static(WEB_DIST));
      // Fallback de SPA: GET sem arquivo correspondente volta ao index.html.
      app.use((req, res, next) => {
        if (req.method !== 'GET') return next();
        res.sendFile(path.join(WEB_DIST, 'index.html'));
      });
    },
  });

  server.define('bi_game', GameRoom);
  await server.listen(PORT);
  console.log(`[bi-server] Banco Imobiliário online em http://localhost:${PORT} (sala "bi_game")`);
}

main().catch((err) => {
  console.error('[bi-server] falha ao iniciar:', err);
  process.exit(1);
});