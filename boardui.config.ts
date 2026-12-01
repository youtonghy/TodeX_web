import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * BoardUI source is licensed, so it lives in the private sibling checkout
 * ../TodeX_boardui (README "Development") and the renderer keeps importing it
 * through '@/components/base/…', '@/utils/cx' and friends. Shared by
 * vite.config.ts and vitest.config.ts; the desktop's electron.vite.config.ts
 * does the same.
 */
const webRoot = import.meta.dirname;
const boardUiRoot = resolve(webRoot, '../TodeX_boardui/src');
if (!existsSync(boardUiRoot)) {
  throw new Error(`BoardUI source not found at ${boardUiRoot}: clone the private youtonghy/TodeX_boardui next to TodeX_web.`);
}

/** Put these before the catch-all '@' alias. */
export const boardUiAliases: Record<string, string> = Object.fromEntries(
  ['components/base', 'components/application', 'components/foundations', 'utils', 'hooks'].map((dir) => [
    `@/${dir}`,
    resolve(boardUiRoot, dir),
  ]),
);

/** Packages the BoardUI files import: the checkout has no node_modules, so they come from this app's. */
export const boardUiDependencies = [
  'react',
  'react-dom',
  'react-aria-components',
  '@internationalized/date',
  '@remixicon/react',
  '@hugeicons/react',
  '@dnd-kit/core',
  '@dnd-kit/sortable',
  '@dnd-kit/utilities',
  'motion',
  'recharts',
  'tailwind-merge',
];
