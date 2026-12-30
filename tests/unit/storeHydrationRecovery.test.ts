import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useTodeXSession, type TodeXSession } from '../../src/renderer/session/useTodeXSession';
import {
  ACTIVE_SELECTION_STORAGE_KEY,
  CONVERSATIONS_STORAGE_KEY,
  defaultSettings,
  SETTINGS_STORAGE_KEY,
  WORKSPACES_STORAGE_KEY,
} from '../../src/renderer/session/helpers';

vi.mock('../../src/renderer/lib/historyKeyStore', () => ({
  loadSealedSecret: vi.fn().mockResolvedValue(null),
  saveSealedSecret: vi.fn().mockResolvedValue(undefined),
}));

let root: Root;
let container: HTMLDivElement;
let session: TodeXSession;

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React });
});

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('STORE-01: keeps renderer unhydrated with zero auto-saves when store:get fails, then loads real data on recovery', async () => {
  const persisted: Record<string, unknown> = {
    [SETTINGS_STORAGE_KEY]: { ...defaultSettings, serverUrl: 'http://127.0.0.9:7345' },
    [WORKSPACES_STORAGE_KEY]: [{
      id: 'w-real',
      name: 'Real Repo',
      path: '/real/repo',
      tenantId: 'local',
      model: '',
      approvalPolicy: 'on-request',
      sandboxMode: 'workspace-write',
      createdAt: 1,
      updatedAt: 1,
    }],
    [CONVERSATIONS_STORAGE_KEY]: [{
      id: 'c-real',
      workspaceId: 'w-real',
      title: 'Real Chat',
      sessionId: 'v2_c-real',
      threadId: '',
      provider: 'codex',
      v2ConversationId: 'c-real',
      permissionMode: 'ask',
      createdAt: 1,
      updatedAt: 1,
    }],
    [ACTIVE_SELECTION_STORAGE_KEY]: { workspaceId: 'w-real', conversationId: 'c-real' },
  };

  let failStore = true;
  const setCalls: Array<[string, unknown]> = [];
  (window as unknown as { todexWeb: unknown }).todexWeb = {
    store: {
      get: vi.fn(async (key: string) => {
        if (failStore) throw new Error('settings store is unreadable (read_failed): EIO');
        return Object.hasOwn(persisted, key) ? persisted[key] : null;
      }),
      set: vi.fn(async (key: string, value: unknown) => {
        setCalls.push([key, value]);
        if (failStore) throw new Error('settings store is unreadable (read_failed); refusing to overwrite');
        if (value === undefined) delete persisted[key];
        else persisted[key] = value;
      }),
    },
  };

  function Harness() {
    session = useTodeXSession();
    return null;
  }

  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);

  // Initial mount while store is unreadable: stays unhydrated and performs ZERO store.set calls.
  await act(async () => {
    root.render(createElement(Harness));
  });
  expect(session.hydrated).toBe(false);
  expect(setCalls).toEqual([]);

  // Disk recovers: focus triggers strict re-hydration, loading real data before auto-save activates.
  failStore = false;
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
    await Promise.resolve();
  });
  expect(session.hydrated).toBe(true);
  expect(session.workspaces.some((w) => w.id === 'w-real')).toBe(true);
  expect(session.conversations.some((c) => c.id === 'c-real')).toBe(true);
  // Real stored data was never replaced with empty defaults.
  expect((persisted[WORKSPACES_STORAGE_KEY] as Array<{ id: string }>).some((w) => w.id === 'w-real')).toBe(true);
  expect((persisted[CONVERSATIONS_STORAGE_KEY] as Array<{ id: string }>).some((c) => c.id === 'c-real')).toBe(true);
});
