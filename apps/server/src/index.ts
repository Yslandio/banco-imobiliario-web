import { Server } from 'colyseus';
import { GameRoom } from './GameRoom';

/**
 * Servidor do modo online (etapa 6 do PLANO.md).
 *
 * - Colyseus autoritativo: o engine roda só aqui; o client recebe o state
 *   espelhado (schema) + eventos JSON para a fila de animação.
 * - Salas via código curto (joinById); 2–4 jogadores (humanos ou bots).
 */

const PORT = Number(process.env.PORT ?? 2567);

async function main(): Promise<void> {
  const server = new Server({
    express: (app) => {
      // Health check simples (útil para smoke tests / monitor).
      app.get('/health', (_req, res) => {
        res.json({ ok: true, game: 'banco-imobiliario' });
      });
    },
  });

  server.define('bi_game', GameRoom);
  await server.listen(PORT);
  console.log(`[bi-server] Banco Imobiliário online em ws://localhost:${PORT} (sala "bi_game")`);
}

main().catch((err) => {
  console.error('[bi-server] falha ao iniciar:', err);
  process.exit(1);
});