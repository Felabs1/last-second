import { defineConfig, type Plugin } from 'vite';

// While developing, the scoreboard and the races run inside the same address as the game.
const api: Plugin = {
  name: 'api',
  configureServer(server) {
    let api: import('./server/api').Api | null = null;
    server.httpServer?.on('close', () => { api?.close(); api = null; });
    server.middlewares.use((req, res, next) => {
      if (!req.url?.startsWith('/api/')) return next();
      (async () => { const m = await server.ssrLoadModule('/server/node.ts') as typeof import('./server/node'); await m.serve(api ??= m.openApi('data/dev.db', 'data/dev-races.db'), req, res); })().catch(next);
    });
  },
};
export default defineConfig(({ isSsrBuild }) => ({ plugins: [api], build: { copyPublicDir: !isSsrBuild } }));
