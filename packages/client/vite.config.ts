import { createLogger, defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The server's port: SERVER_PORT, else PORT, the one the server itself listens on.
const target = `http://127.0.0.1:${process.env.SERVER_PORT || process.env.PORT || 4000}`;

// A live connection (terminal, events, preview) cut on one side — tab reloaded or closed,
// server restarted — is normal: no stack trace in the console for it (ECONNABORTED on Windows).
const CUT = new Set(['ECONNABORTED', 'ECONNRESET', 'EPIPE']);
const logger = createLogger();
const logError = logger.error;
logger.error = (msg, options) => {
  const code = (options?.error as NodeJS.ErrnoException | undefined)?.code;
  if (msg.includes('ws proxy') && code && CUT.has(code)) return;
  logError(msg, options);
};

export default defineConfig({
  plugins: [react()],
  customLogger: logger,
  server: {
    port: Number(process.env.CLIENT_PORT ?? 5173),
    // The e2e run probes 127.0.0.1, where Vite's default (localhost) may answer on ::1 only.
    host: process.env.CLIENT_HOST || undefined,
    strictPort: true,
    // The server only takes a request that acts from a page of the same address (ADR-0032):
    // the proxy keeps the page's Host (Vite's short form would change it to the server's).
    proxy: {
      '/api': { target, changeOrigin: false },
      '/ws': { target, ws: true, changeOrigin: false },
      '/preview': { target, changeOrigin: false },
      '/replay': { target, changeOrigin: false },
      '/live': { target, ws: true, changeOrigin: false },
    },
  },
});
