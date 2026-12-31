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

it('POOL-04: initial load failure settling after a newer refresh succeeds does not wipe the newer manifests', async () => {
  const persisted: Record<string, unknown> = {
    [SETTINGS_STORAGE_KEY]: { ...defaultSettings, serverUrl: 'http://127.0.0.1:7345' },
    [WORKSPACES_STORAGE_KEY]: [{
      id: 'w1',
      name: 'Repo',
      path: '/repo',
      tenantId: 'local',
      model: '',
      approvalPolicy: 'on-request',
      sandboxMode: 'workspace-write',
      createdAt: 1,
      updatedAt: 1,
    }],
  };
  (window as unknown as { todexWeb: unknown }).todexWeb = {
    store: {
      get: vi.fn(async (key: string) => (Object.hasOwn(persisted, key) ? persisted[key] : null)),
      set: vi.fn(async (key: string, value: unknown) => {
        if (value === undefined) delete persisted[key];
        else persisted[key] = value;
      }),
    },
  };

  let rejectInitialList!: (err: Error) => void;
  let listCalls = 0;
  const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/v2/providers')) {
      return new Response(JSON.stringify({ providers: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    if (url.includes('/v2/conversations')) {
      listCalls += 1;
      if (listCalls === 1) {
        // Initial load A stays pending and fails AFTER refresh B succeeds.
        return await new Promise<Response>((_, reject) => { rejectInitialList = reject; });
      }
      return new Response(JSON.stringify({
        conversations: [{
          schemaVersion: 1,
          id: 'c-fresh',
          provider: 'codex',
          ownerId: 'o',
          workspace: '/repo',
          workspaceId: 'w1',
          title: 'Fresh Chat',
          status: 'idle',
          lastSequence: 5,
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:05.000Z',
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json', ETag: '"v2"' } });
    }
    return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  vi.stubGlobal('fetch', fetchSpy);

  function Harness() {
    session = useTodeXSession();
    return null;
  }

  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);

  await act(async () => {
    root.render(createElement(Harness));
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
  });
  expect(session.hydrated).toBe(true);
  expect(listCalls).toBe(1);

  // Trigger a newer refresh B via focus; it supersedes requestSeq=1 and populates c-fresh.
  await act(async () => {
    window.dispatchEvent(new Event('focus'));
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
  });
  expect(listCalls).toBeGreaterThanOrEqual(2);
  expect(session.conversations.some((c) => c.v2ConversationId === 'c-fresh')).toBe(true);
  expect(session.v2Conversations.some((c) => c.id === 'c-fresh')).toBe(true);
  expect(session.directorySyncStatus).toBe('ready');

  // Now initial load A finally rejects — it MUST NOT wipe B's confirmed manifests
  // or leave directorySyncStatus stuck in 'loading'!
  await act(async () => {
    rejectInitialList(new Error('stale initial timeout'));
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
  });
  expect(session.conversations.some((c) => c.v2ConversationId === 'c-fresh')).toBe(true);
  expect(session.v2Conversations.some((c) => c.id === 'c-fresh')).toBe(true);
  expect(session.directorySyncStatus).toBe('ready');
  vi.unstubAllGlobals();
});
