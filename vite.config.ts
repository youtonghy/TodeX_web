import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig, type Plugin } from 'vite';
import { boardUiAliases, boardUiDependencies } from './boardui.config.ts';
import { createReleaseCatalogHandler } from './server/releases.ts';
import { resolveBuildMetadata } from './scripts/build-metadata.ts';

const webRoot = import.meta.dirname;
const buildMeta = resolveBuildMetadata({ cwd: webRoot });

// Serves the same /api/releases catalog as the production Node server so
// `pnpm dev` exercises the live downloads flow.
const releasesApi: Plugin = {
  name: 'todex-releases-api',
  configureServer(server) {
    const handler = createReleaseCatalogHandler();
    server.middlewares.use('/api/releases', (req, res) => handler(req, res));
  },
};

export default defineConfig({
  define: {
    __TODEX_BUILD_VERSION__: JSON.stringify(buildMeta.version),
    __TODEX_BUILD_DATE__: JSON.stringify(buildMeta.date),
    __TODEX_BUILD_BRANCH__: JSON.stringify(buildMeta.branch),
    __TODEX_BUILD_COMMIT__: JSON.stringify(buildMeta.commit),
  },
  plugins: [react(), tailwindcss(), releasesApi],
  resolve: {
    dedupe: [...new Set(['react', 'react-dom', 'react-aria-components', ...boardUiDependencies])],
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
