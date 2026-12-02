import { defineConfig } from 'vite';

// ── lifeline ──────────────────────────────────────────────────────
// In "play" mode (what Run Ocean.bat starts), the page holds a server-sent
// events connection open to /__lifeline. When the last tab's connection
// drops, the server waits a moment — a page refresh reconnects within it —
// then exits, so the launcher's terminal window closes itself.
// A held-open connection rather than a polled heartbeat: browsers throttle
// timers in background tabs, and polling would shut the game down under you.
const GRACE_MS = 4000;

function lifeline() {
  let clients = 0;
  let timer = null;
  return {
    name: 'ocean-lifeline',
    apply: 'serve',
    configureServer(server) {
      if (server.config.mode !== 'play') return;
      server.middlewares.use('/__lifeline', (req, res) => {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
          Connection: 'keep-alive',
        });
        res.write(': connected\n\n');
        clients++;
        clearTimeout(timer);
        const ping = setInterval(() => res.write(': ping\n\n'), 25000);
        req.on('close', () => {
          clearInterval(ping);
          clients--;
          if (clients > 0) return;
          timer = setTimeout(() => {
            if (clients > 0) return;
            server.config.logger.info('\n  Game closed — shutting down.\n');
            process.exit(0);
          }, GRACE_MS);
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [lifeline()],
});
