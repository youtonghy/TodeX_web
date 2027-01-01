import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { boardUiAliases, boardUiDependencies } from './boardui.config.ts';

const webRoot = import.meta.dirname;

// Node 25+ has its own `localStorage`, undefined without a backing file, which
// keeps jsdom's from being installed. Older Nodes may not know the flag.
const webStorageOff = process.allowedNodeEnvironmentFlags.has('--experimental-webstorage')
  ? ['--no-experimental-webstorage']
  : [];

export default defineConfig({
  define: {
    __TODEX_BUILD_VERSION__: JSON.stringify('DEV0.0.0'),
    __TODEX_BUILD_DATE__: JSON.stringify('2026-10-20'),
    __TODEX_BUILD_BRANCH__: JSON.stringify('main'),
    __TODEX_BUILD_COMMIT__: JSON.stringify('a1b2c3d'),
  },
  resolve: {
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
    dedupe: boardUiDependencies,
  },
  test: {
    environment: 'jsdom',
    execArgv: webStorageOff,
    include: ['tests/unit/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    clearMocks: true,
    restoreMocks: true,
  },
});
