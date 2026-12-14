import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import type { Plugin } from 'vite';
import { LocalRoomManager } from './src/server/localRoomManager';

function localRoomPlugin(): Plugin {
  const manager = new LocalRoomManager();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const attachMiddleware = (middlewares: any) => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    middlewares.use(async (req: any, res: any, next: () => void) => {
      const rawUrl: string = req.url ?? '';
      if (!rawUrl.startsWith('/api/rooms')) {
        return next();
      }

      const urlObj = new URL(rawUrl, 'http://localhost');
      const pathname = urlObj.pathname;
      const method = (req.method ?? 'GET').toUpperCase();

      const sendJson = (status: number, payload: unknown) => {
        res.statusCode = status;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.end(JSON.stringify(payload));
      };

      const readBody = (): Promise<Record<string, unknown>> =>
        new Promise((resolve, reject) => {
          let raw = '';
          req.on('data', (chunk: unknown) => {
            raw += String(chunk);
          });
          req.on('end', () => {
            if (!raw.trim()) return resolve({});
            try {
              resolve(JSON.parse(raw));
            } catch (e) {
              reject(e);
            }
          });
          req.on('error', reject);
        });

      try {
        // GET /api/rooms
        if (method === 'GET' && pathname === '/api/rooms') {
          return sendJson(200, { rooms: manager.listRooms() });
        }

        // POST /api/rooms (create room)
        if (method === 'POST' && pathname === '/api/rooms') {
          const body = await readBody();
          const created = manager.createRoom({
            hostName: String(body.hostName ?? 'Host'),
            playerCount: body.playerCount === 3 ? 3 : 4,
            customRoomId:
              typeof body.customRoomId === 'string' ? body.customRoomId : undefined,
          });
          return sendJson(200, created);
        }

        // Match /api/rooms/:roomId/:sub?
        const match = pathname.match(/^\/api\/rooms\/([^/]+)(?:\/([^/]+))?$/);
        if (!match) {
          return sendJson(404, { error: 'Endpoint tidak ditemukan.' });
        }

        const roomId = decodeURIComponent(match[1]);
        const sub = match[2] ?? '';

        // GET /api/rooms/:roomId/events?clientId=... (SSE live stream)
        if (method === 'GET' && sub === 'events') {
          const clientId = urlObj.searchParams.get('clientId') ?? '';
          res.statusCode = 200;
          res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
          res.setHeader('Cache-Control', 'no-cache');
          res.setHeader('Connection', 'keep-alive');
          res.flushHeaders?.();

          const unsubscribe = manager.subscribe(roomId, clientId, (snapshot) => {
            res.write(`data: ${JSON.stringify(snapshot)}\n\n`);
          });

          const heartbeat = setInterval(() => {
            res.write(': ping\n\n');
          }, 15000);

          req.on('close', () => {
            clearInterval(heartbeat);
            unsubscribe();
          });
          return;
        }

        // POST /api/rooms/:roomId/join
        if (method === 'POST' && sub === 'join') {
          const body = await readBody();
          const joined = manager.joinRoom({
            roomId,
            playerName: String(body.playerName ?? 'Pemain'),
          });
          return sendJson(200, joined);
        }

        // POST /api/rooms/:roomId/config
        if (method === 'POST' && sub === 'config') {
          const body = await readBody();
          const snapshot = manager.updateRoomConfig({
            roomId,
            clientId: String(body.clientId ?? ''),
            playerCount:
              body.playerCount === 3 || body.playerCount === 4
                ? body.playerCount
                : undefined,
            seatBotDifficulty:
              body.seatBotDifficulty && typeof body.seatBotDifficulty === 'object'
                ? (body.seatBotDifficulty as {
                    seatIndex: number;
                    difficulty: 'EASY_FSM' | 'MEDIUM_BT' | 'HARD_HTN';
                  })
                : undefined,
            seatBotLevel:
              body.seatBotLevel && typeof body.seatBotLevel === 'object'
                ? (body.seatBotLevel as {
                    seatIndex: number;
                    level: 'LOW' | 'MEDIUM' | 'HIGH';
                  })
                : undefined,
            botDelayMs:
              typeof body.botDelayMs === 'number' ? body.botDelayMs : undefined,
          });
          return sendJson(200, { snapshot });
        }

        // POST /api/rooms/:roomId/start
        if (method === 'POST' && sub === 'start') {
          const body = await readBody();
          const snapshot = manager.startGame(roomId, String(body.clientId ?? ''));
          return sendJson(200, { snapshot });
        }

        // POST /api/rooms/:roomId/leave
        if (method === 'POST' && sub === 'leave') {
          const body = await readBody();
          manager.leaveRoom(roomId, String(body.clientId ?? ''));
          return sendJson(200, { ok: true });
        }

        // POST /api/rooms/:roomId/action
        if (method === 'POST' && sub === 'action') {
          const body = await readBody();
          const snapshot = manager.performAction(
            roomId,
            String(body.clientId ?? ''),
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            body.action as any
          );
          return sendJson(200, { snapshot });
        }

        return sendJson(404, { error: 'Aksi room tidak dikenali.' });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Terjadi kesalahan server.';
        return sendJson(400, { error: message });
      }
    });
  };

  return {
    name: 'ceki-local-room-server',
    configureServer(server) {
      attachMiddleware(server.middlewares);
    },
    configurePreviewServer(server) {
      attachMiddleware(server.middlewares);
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localRoomPlugin()],
  server: {
    host: true,
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
