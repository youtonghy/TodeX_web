import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { boardUiAliases, boardUiDependencies } from './boardui.config.ts';
import { createBackendProxy, deploymentConfig, parseBackendList } from './server/backends.ts';
import { createReleaseCatalogHandler } from './server/releases.ts';

const webRoot = import.meta.dirname;
const buildVersion = process.env.TODEX_BUILD_VERSION?.trim() || 'DEV0.0.0';

// Serves the same /api/releases catalog as the production Node server so
// `pnpm dev` exercises the live downloads flow.
const releasesApi: Plugin = {
  name: 'todex-releases-api',
  configureServer(server) {
    const handler = createReleaseCatalogHandler();
    server.middlewares.use('/api/releases', (req, res) => handler(req, res));
  },
};

// Mirrors the production server's managed mode: `TODEX_BACKENDS=… pnpm dev`
// serves /api/config and proxies /backend/<id>/ (REST and WebSocket).
const deploymentApi: Plugin = {
  name: 'todex-deployment-api',
  configureServer(server) {
    const backends = parseBackendList(process.env.TODEX_BACKENDS);
    const config = deploymentConfig(backends);
    server.middlewares.use('/api/config', (_req, res) => {
      res.setHeader('content-type', 'application/json');
      res.setHeader('cache-control', 'no-store');
      res.end(JSON.stringify(config));
    });
    if (!backends.length) return;
    const proxy = createBackendProxy(backends);
    server.middlewares.use((req, res, next) => proxy.handleRequest(req, res, next));
    server.httpServer?.on('upgrade', (req, socket, head) => {
      proxy.handleUpgrade(req, socket, head);
    });
  },
};

export default defineConfig({
  define: {
    __TODEX_BUILD_VERSION__: JSON.stringify(buildVersion),
  },
  plugins: [react(), tailwindcss(), releasesApi, deploymentApi],
  resolve: {
    dedupe: [...new Set(['react', 'react-dom', '@heroui/react', 'react-aria-components', ...boardUiDependencies])],
    alias: {
      // BoardUI components import through '@/…'; its directories must come
      // before the catch-all '@'.
      ...boardUiAliases,
      '@': resolve(webRoot, 'src/renderer'),
      '@renderer': resolve(webRoot, 'src/renderer'),
      '@todex/protocol': resolve(webRoot, '../TodeX_protocol/src'),
      // Protocol sources import @noble/*: resolve them from this app (as the
      // desktop does), never a second copy under ../TodeX_protocol/node_modules.
      '@noble/ciphers': resolve(webRoot, 'node_modules/@noble/ciphers'),
      '@noble/curves': resolve(webRoot, 'node_modules/@noble/curves'),
      '@noble/hashes': resolve(webRoot, 'node_modules/@noble/hashes'),
      '@noble/post-quantum': resolve(webRoot, 'node_modules/@noble/post-quantum'),
      '@react-native-community/netinfo': resolve(webRoot, 'src/renderer/stubs/netinfo.ts'),
    },
  },
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    outDir: 'dist-client',
    sourcemap: false,
  },
});
