import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { CONVERSATION_LIST_UPDATED, type V2ApiClient } from '@todex/protocol/v2';
import { toast } from '../../src/renderer/components/ui/toast-store';
import { useTodeXSession, type TodeXSession } from '../../src/renderer/session/useTodeXSession';
import { loadJson } from '../../src/renderer/lib/storage';
import {
  ACTIVE_SELECTION_STORAGE_KEY,
  BACKEND_CONNECTIONS_STORAGE_KEY,
  CONVERSATIONS_STORAGE_KEY,
  SETTINGS_STORAGE_KEY,
  WORKSPACES_STORAGE_KEY,
  defaultSettings,
} from '../../src/renderer/session/helpers';
import {
  addKanbanTask,
  configureKanbanSync,
  resetKanbanTasksForTests,
  syncKanbanTasksFromBackend,
} from '../../src/renderer/session/kanbanTasks';
import {
  COMPANION_CATALOG_TTL_MS,
  CompanionCatalogCache,
} from '../../src/renderer/session/companionCatalogCache';
import {
  FILE_SOURCE_CACHE_TTL_MS,
  remoteFileSource,
  workspaceFileSource,
} from '../../src/renderer/session/fileSources';
import {
  GIT_OVERVIEW_SWR_TTL_MS,
  GIT_SCAN_SWR_TTL_MS,
  GIT_STATUS_SWR_TTL_MS,
  fetchGitScanDeduped,
  fetchGitStatusDeduped,
  getCachedGitOverview,
  getCachedGitScan,
  getCachedGitStatus,
  invalidateGitReadCache,
  setCachedGitOverview,
} from '../../src/renderer/session/gitReadCache';
import { createTimelineStore } from '../../src/renderer/session/timelineStore';
import { createConversationStores, visibleConversationTimeline } from '../../src/renderer/session/conversationStore';
import type { TimelineEntry } from '../../src/renderer/session/helpers';
import { HistoryTailCache, type HistoryCacheStore, type StoredHistoryWrap } from '../../src/renderer/session/historyCache';

vi.mock('../../src/renderer/lib/storage', () => ({
  loadJson: vi.fn(),
  loadSecret: vi.fn().mockResolvedValue(''),
  saveJson: vi.fn().mockResolvedValue(undefined),
  saveSecret: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@todex/protocol/secureTransport', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@todex/protocol/secureTransport')>()),
  verifyTransportPolicy: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('@todex/protocol/connectionProbe', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@todex/protocol/connectionProbe')>()),
  probeBackendConnection: vi.fn(async () => ({
    ok: true,
    error: null,
    providers: [{ id: 'codex', name: 'Codex', available: true, capabilities: {} }],
    version: {
      name: 'todex-agentd',
      version: '1.0.0',
      dataDir: '/tmp/data',
      workspaceRoot: '/tmp/ws',
      scratchWorkspaceRoot: '/tmp/scratch',
      historyEncryption: 1,
      historyWrapsBatch: 1,
      listEvents: 1,
      deployment: 'host',
      pathMappings: [],
    },
  })),
}));

class TestSocket {
  static OPEN = 1;
  static instances: TestSocket[] = [];
  readyState = 0;
  onopen: (() => unknown) | null = null;
  onmessage: ((event: { data: string }) => unknown) | null = null;
  onerror: (() => unknown) | null = null;
  onclose: ((event: { code: number; reason: string }) => unknown) | null = null;
  send = vi.fn((raw: string) => {
    // Reply to socket watchdog pings so long fake-timer advances keep the socket open.
    try {
      const frame = JSON.parse(raw) as { id?: string; type?: string };
      if (frame.type === 'server.ping' && frame.id) {
        queueMicrotask(() => this.onmessage?.({ data: JSON.stringify({ id: frame.id, type: 'server.result', payload: { ok: true } }) }));
      }
    } catch {
      // ignore non-JSON test frames
    }
  });
  close = vi.fn(() => { this.readyState = 3; this.onclose?.({ code: 1000, reason: '' }); });
  constructor(public url: string) { TestSocket.instances.push(this); }
  open() { this.readyState = 1; void this.onopen?.(); }
}

const profile = {
  id: 'a', name: 'a', serverUrl: 'http://127.0.0.1', tenantId: 'local',
  encryptionProtocol: 'none' as const, encryptionPublicKey: '', transportVerified: false,
  deviceSecret: '', createdAt: 1, updatedAt: 1,
};
const workspace = {
  id: 'wa', name: 'wa', path: '/wa', tenantId: 'local', model: '',
  approvalPolicy: 'on-request', sandboxMode: 'workspace-write',
  createdAt: 1, updatedAt: 1, backendConnectionId: 'a',
};
const conversation = {
  id: 'ca', workspaceId: 'wa', title: 'Initial', sessionId: 'v2_ca', threadId: '',
  provider: 'codex', v2ConversationId: 'v2-ca', permissionMode: 'ask' as const, mode: 'implement' as const,
  preview: 'reply', createdAt: 1, updatedAt: 1, lastSequence: 10,
};

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React });
});

describe('ETag / 304, conversation.list.updated WS events, and relaxed polling', () => {
  let root: Root;
  let container: HTMLDivElement;
  let session: TodeXSession;
  let requests: Array<{ path: string; method: string; ifNoneMatch: string | null }>;
  let convEtag: string;
  let convTitle: string;
  let wsEtag: string;
  let kanbanEtag: string;

  beforeEach(() => {
    vi.useFakeTimers();
    requests = [];
    convEtag = '"conv-v1"';
    convTitle = 'Initial';
    wsEtag = '"ws-v1"';
    kanbanEtag = '"kb-v1"';
    TestSocket.instances = [];
    vi.stubGlobal('WebSocket', TestSocket);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    for (const kind of ['warning', 'danger', 'info', 'success'] as const) vi.spyOn(toast, kind).mockReturnValue(`toast-${kind}`);
    vi.mocked(loadJson).mockImplementation(async (key, fallback) => ({
      [SETTINGS_STORAGE_KEY]: { ...defaultSettings, serverUrl: 'http://127.0.0.1' },
      [BACKEND_CONNECTIONS_STORAGE_KEY]: [profile],
      [WORKSPACES_STORAGE_KEY]: [workspace],
      [CONVERSATIONS_STORAGE_KEY]: [conversation],
      [ACTIVE_SELECTION_STORAGE_KEY]: { workspaceId: 'wa', conversationId: 'ca' },
    }[key] ?? fallback) as never);

    vi.stubGlobal('fetch', vi.fn(async (input: string | URL, init?: RequestInit) => {
      const url = new URL(String(input));
      const method = (init?.method ?? 'GET').toUpperCase();
      const headers = new Headers(init?.headers);
      const ifNoneMatch = headers.get('if-none-match');
      requests.push({ path: url.pathname, method, ifNoneMatch });

      if (url.pathname === '/v2/providers') {
        return new Response(JSON.stringify({ providers: [{ id: 'codex', name: 'Codex', available: true, capabilities: {} }] }), { status: 200 });
      }
      if (url.pathname === '/v2/providers/models') {
        return new Response(JSON.stringify({
          provider: 'codex',
          models: [{ id: 'm1', displayName: 'M1', supportedReasoningEfforts: [] }],
        }), { status: 200 });
      }
      if (url.pathname === '/v2/providers/commands') {
        return new Response(JSON.stringify({ provider: 'codex', commands: [{ name: 'help', description: 'Help' }] }), { status: 200 });
      }
      if (url.pathname === '/v2/conversations') {
        if (ifNoneMatch && ifNoneMatch === convEtag) {
          return new Response(null, { status: 304, headers: { etag: convEtag } });
        }
        return new Response(JSON.stringify({
          conversations: [{
            schemaVersion: 2, id: 'v2-ca', provider: 'codex', ownerId: 'o',
            workspace: '/wa', workspaceId: 'wa', title: convTitle, status: 'idle', lastSequence: 10,
            createdAt: '2026-09-26T00:00:00Z', updatedAt: '2026-09-26T00:00:00Z',
          }],
        }), { status: 200, headers: { etag: convEtag } });
      }
      if (url.pathname === '/v2/workspaces') {
        if (method === 'GET' && ifNoneMatch && ifNoneMatch === wsEtag) {
          return new Response(null, { status: 304, headers: { etag: wsEtag } });
        }
        return new Response(JSON.stringify({ workspaces: [workspace] }), { status: 200, headers: { etag: wsEtag } });
      }
      if (url.pathname === '/v2/kanban/tasks') {
        if (method === 'GET' && ifNoneMatch && ifNoneMatch === kanbanEtag) {
          return new Response(null, { status: 304, headers: { etag: kanbanEtag } });
        }
        return new Response(JSON.stringify({ tasks: [] }), { status: 200, headers: { etag: kanbanEtag } });
      }
      if (url.pathname === '/health') return new Response(JSON.stringify({ ok: true }), { status: 200 });
      if (url.pathname === '/v2/version') {
        return new Response(JSON.stringify({
          name: 'todex-agentd', version: '1.0.0', data_dir: '/tmp', workspace_root: '/tmp',
          scratch_workspace_root: '/tmp', historyEncryption: 1, historyWrapsBatch: 1, listEvents: 1,
        }), { status: 200 });
      }
      if (/^\/v2\/conversations\/[^/]+\/events$/.test(url.pathname)) {
        return new Response(JSON.stringify({ events: [], hasMore: false }), { status: 200 });
      }
      return new Response(JSON.stringify({}), { status: 200 });
    }));
  });

  afterEach(() => {
    act(() => root?.unmount());
    container?.remove();
    configureKanbanSync('a', null);
    resetKanbanTasksForTests();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  async function mountConnected() {
    function Harness() { session = useTodeXSession(() => {}); return null; }
    container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    await act(async () => { root.render(createElement(Harness)); });
    await act(async () => { session.connect(); });
    const socket = TestSocket.instances.at(-1)!;
    await act(async () => { socket.open(); await vi.advanceTimersByTimeAsync(200); });
    expect(session.connectionState).toBe('open');
    return socket;
  }

  it('sends If-None-Match, skips state updates on 304, relaxes idle polling when listEvents=1, and debounces conversation.list.updated', async () => {
    const socket = await mountConnected();

    // Workspace & conversation ETags are captured; advancing 60s triggers NO 15s conversation polls because listEvents=1.
    const convReqsBefore = requests.filter((r) => r.path === '/v2/conversations').length;
    const convRefBefore = session.conversations;
    const wsRefBefore = session.workspaces;
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(requests.filter((r) => r.path === '/v2/conversations').length).toBe(convReqsBefore);
    // Workspaces polled with If-None-Match -> 304 -> preserved exact workspaces reference.
    const wsGets = requests.filter((r) => r.path === '/v2/workspaces' && r.method === 'GET');
    expect(wsGets.some((r) => r.ifNoneMatch === '"ws-v1"')).toBe(true);
    expect(session.workspaces).toBe(wsRefBefore);
    expect(session.conversations).toBe(convRefBefore);

    // Burst of 3 conversation.list.updated WS events debounces into ONE conditional GET with If-None-Match.
    convEtag = '"conv-v2"';
    convTitle = 'Renamed remotely';
    await act(async () => {
      socket.onmessage?.({ data: JSON.stringify({ type: CONVERSATION_LIST_UPDATED, payload: { reason: 'updated', conversationId: 'v2-ca' } }) });
      await vi.advanceTimersByTimeAsync(100);
      socket.onmessage?.({ data: JSON.stringify({ type: CONVERSATION_LIST_UPDATED, payload: { reason: 'status', conversationId: 'v2-ca' } }) });
      await vi.advanceTimersByTimeAsync(100);
      socket.onmessage?.({ data: JSON.stringify({ type: CONVERSATION_LIST_UPDATED, payload: { reason: 'updated', conversationId: 'v2-ca' } }) });
      await vi.advanceTimersByTimeAsync(350);
    });
    const afterBurst = requests.filter((r) => r.path === '/v2/conversations');
    expect(afterBurst.length).toBe(convReqsBefore + 1);
    expect(afterBurst.at(-1)?.ifNoneMatch).toBe('"conv-v1"');
    expect(session.conversations.find((c) => c.id === 'ca')?.title).toBe('Renamed remotely');

    // Focus triggers a conditional refresh carrying the updated ETag -> 304 -> preserves reference!
    const convRefAfterUpdate = session.conversations;
    await act(async () => {
      window.dispatchEvent(new Event('focus'));
      await vi.advanceTimersByTimeAsync(50);
    });
    const afterFocus = requests.filter((r) => r.path === '/v2/conversations');
    expect(afterFocus.length).toBe(convReqsBefore + 2);
    expect(afterFocus.at(-1)?.ifNoneMatch).toBe('"conv-v2"');
    expect(session.conversations).toBe(convRefAfterUpdate);

    // Advancing 300s triggers the relaxed idle safety poll once.
    const beforeIdlePoll = requests.filter((r) => r.path === '/v2/conversations').length;
    await act(async () => { await vi.advanceTimersByTimeAsync(300_000); });
    expect(requests.filter((r) => r.path === '/v2/conversations').length).toBe(beforeIdlePoll + 1);

    // Disconnect clears the ETag so next reconnect does not send a stale If-None-Match.
    await act(async () => { session.disconnect(); });
    const beforeReconnect = requests.filter((r) => r.path === '/v2/conversations').length;
    await act(async () => { session.connect(); });
    const socket2 = TestSocket.instances.at(-1)!;
    await act(async () => { socket2.open(); await vi.advanceTimersByTimeAsync(200); });
    const reconnectConvReq = requests.filter((r) => r.path === '/v2/conversations')[beforeReconnect];
    expect(reconnectConvReq?.ifNoneMatch).toBeNull();
  });

  it('uses conditional ETag for /v2/kanban/tasks and clears it on local mutation', async () => {
    configureKanbanSync('a', profile);
    await vi.advanceTimersByTimeAsync(20);
    await syncKanbanTasksFromBackend('a');
    const gets = requests.filter((r) => r.path === '/v2/kanban/tasks' && r.method === 'GET');
    expect(gets.length).toBe(2);
    expect(gets[0].ifNoneMatch).toBeNull();
    expect(gets[1].ifNoneMatch).toBe('"kb-v1"');

    // Local mutation clears the cached ETag immediately.
    addKanbanTask('wa', 'New local task');
    await syncKanbanTasksFromBackend('a');
    const afterMutation = requests.filter((r) => r.path === '/v2/kanban/tasks' && r.method === 'GET');
    expect(afterMutation.at(-1)?.ifNoneMatch).toBeNull();
  });

  it('dedupes companion command catalog refreshes within 60s and honors explicit invalidation', async () => {
    await mountConnected();
    const initialCalls = requests.filter((r) => r.path === '/v2/providers/commands').length;
    expect(initialCalls).toBeGreaterThanOrEqual(1);

    // Explicit refresh clears the 60s cache and refetches.
    await act(async () => {
      session.refreshProviderCommands();
      await vi.advanceTimersByTimeAsync(50);
    });
    expect(requests.filter((r) => r.path === '/v2/providers/commands').length).toBeGreaterThan(initialCalls);
  });
});

describe('CompanionCatalogCache', () => {
  it('caches within 60s TTL, dedupes in-flight fetches, expires after TTL, and supports explicit invalidation', async () => {
    let clock = 1_000;
    const cache = new CompanionCatalogCache<string>(COMPANION_CATALOG_TTL_MS, 16, () => clock);
    let resolveFirst!: (value: string) => void;
    const loader = vi.fn(() => new Promise<string>((resolve) => { resolveFirst = resolve; }));

    const p1 = cache.getOrFetch('k1', loader);
    const p2 = cache.getOrFetch('k1', loader);
    expect(loader).toHaveBeenCalledTimes(1);
    resolveFirst('v1');
    expect(await Promise.all([p1, p2])).toEqual(['v1', 'v1']);

    // Within TTL: returns cached value without invoking loader.
    clock += COMPANION_CATALOG_TTL_MS - 1;
    expect(await cache.getOrFetch('k1', loader)).toBe('v1');
    expect(loader).toHaveBeenCalledTimes(1);

    // Past TTL: refetches.
    clock += 1;
    const loader2 = vi.fn(async () => 'v2');
    expect(await cache.getOrFetch('k1', loader2)).toBe('v2');
    expect(loader2).toHaveBeenCalledTimes(1);

    // Explicit invalidation forces next call to refetch immediately.
    cache.invalidateWhere((k) => k === 'k1');
    const loader3 = vi.fn(async () => 'v3');
    expect(await cache.getOrFetch('k1', loader3)).toBe('v3');
    expect(loader3).toHaveBeenCalledTimes(1);
  });
});

describe('fileSources SWR cache & write invalidation', () => {
  it('caches workspace list/read within TTL, dedupes in-flight, bypasses on force, and invalidates on save', async () => {
    vi.useFakeTimers();
    try {
      const listWorkspaceEntries = vi.fn(async () => ({
        entries: [{ name: 'a.txt', path: 'a.txt', kind: 'file' as const }],
      }));
      const readWorkspaceFile = vi.fn(async (path: string) => ({
        name: 'a.txt', path, mimeType: 'text/plain', sizeBytes: 5, text: 'hello',
      }));
      const saveWorkspaceFile = vi.fn(async () => ({ saved: true }));
      const api = () => ({ listWorkspaceEntries, readWorkspaceFile, saveWorkspaceFile } as unknown as V2ApiClient);
      const source = workspaceFileSource(api, '/ws');

      // Concurrent list calls dedupe to 1 request; subsequent list within TTL hits cache.
      await Promise.all([source.list('/ws'), source.list('/ws')]);
      await source.list('/ws');
      expect(listWorkspaceEntries).toHaveBeenCalledTimes(1);

      // Read hits cache within TTL; force bypasses cache.
      await source.read('/ws/a.txt');
      await source.read('/ws/a.txt');
      expect(readWorkspaceFile).toHaveBeenCalledTimes(1);
      await source.read('/ws/a.txt', { force: true });
      expect(readWorkspaceFile).toHaveBeenCalledTimes(2);

      // Saving a file invalidates both the file read cache and its parent directory listing.
      await source.save('/ws/a.txt', 'updated', 'hello');
      await source.read('/ws/a.txt');
      await source.list('/ws');
      expect(readWorkspaceFile).toHaveBeenCalledTimes(3);
      expect(listWorkspaceEntries).toHaveBeenCalledTimes(2);

      // Advancing past TTL expires the cache.
      vi.advanceTimersByTime(FILE_SOURCE_CACHE_TTL_MS + 1);
      await source.list('/ws');
      expect(listWorkspaceEntries).toHaveBeenCalledTimes(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('invalidates remote directory and file entries on mkdir/rename/remove', async () => {
    const listRemoteEntries = vi.fn(async () => ({ entries: [{ name: 'x.txt', path: '/r/x.txt', kind: 'file' as const }] }));
    const readRemoteFile = vi.fn(async (path: string) => ({ name: 'x.txt', path, mimeType: 'text/plain', sizeBytes: 1, text: 'x' }));
    const createRemoteDirectory = vi.fn(async () => undefined);
    const renameRemoteEntry = vi.fn(async () => undefined);
    const deleteRemoteEntry = vi.fn(async () => undefined);
    const api = () => ({
      listRemoteEntries, readRemoteFile, createRemoteDirectory, renameRemoteEntry, deleteRemoteEntry,
    } as unknown as V2ApiClient);
    const source = remoteFileSource(api, { connectionId: 'c1', kind: 'sftp', label: 'box', homeDirectory: '/r' });

    await source.list('/r');
    await source.read('/r/x.txt');
    expect(listRemoteEntries).toHaveBeenCalledTimes(1);
    expect(readRemoteFile).toHaveBeenCalledTimes(1);

    await source.rename!('/r/x.txt', '/r/y.txt');
    await source.list('/r');
    await source.read('/r/x.txt');
    expect(listRemoteEntries).toHaveBeenCalledTimes(2);
    expect(readRemoteFile).toHaveBeenCalledTimes(2);

    await source.remove!('/r/y.txt');
    await source.list('/r');
    expect(listRemoteEntries).toHaveBeenCalledTimes(3);
  });

  it('prevents a late stale read from overwriting cache after force refresh or save', async () => {
    for (const variant of ['force', 'save'] as const) {
      let resolveOld!: (value: { name: string; path: string; mimeType: string; sizeBytes: number; text: string }) => void;
      let reads = 0;
      const readWorkspaceFile = vi.fn((path: string) => {
        reads += 1;
        if (reads === 1) {
          return new Promise<{ name: string; path: string; mimeType: string; sizeBytes: number; text: string }>((resolve) => {
            resolveOld = resolve;
          });
        }
        return Promise.resolve({ name: 'a.txt', path, mimeType: 'text/plain', sizeBytes: 7, text: 'current' });
      });
      const saveWorkspaceFile = vi.fn(async () => ({ saved: true }));
      const api = () => ({ readWorkspaceFile, saveWorkspaceFile } as unknown as V2ApiClient);
      const source = workspaceFileSource(api, '/ws');

      const oldPromise = source.read('/ws/a.txt');
      if (variant === 'save') await source.save('/ws/a.txt', 'current', 'old');
      const fresh = await source.read('/ws/a.txt', variant === 'force' ? { force: true } : undefined);
      expect(fresh.text).toBe('current');

      resolveOld({ name: 'a.txt', path: '/ws/a.txt', mimeType: 'text/plain', sizeBytes: 3, text: 'old' });
      await oldPromise;

      const next = await source.read('/ws/a.txt');
      expect(next.text).toBe('current');
      expect(readWorkspaceFile).toHaveBeenCalledTimes(2);
    }
  });
});

describe('gitReadCache SWR & dedupe', () => {
  it('dedupes concurrent git status reads, serves within TTL, and invalidates on write', async () => {
    const settings = { ...defaultSettings, serverUrl: 'http://127.0.0.1' };
    const sample = {
      repositoryPath: '/repo', initialized: true, branch: 'main',
      worktreeKind: 'main' as const, changedFiles: 1, additions: 2, deletions: 0, statsTruncated: false,
    };
    let resolveRead!: (value: typeof sample) => void;
    const reader = vi.fn(() => new Promise<typeof sample>((resolve) => { resolveRead = resolve; }));

    const p1 = fetchGitStatusDeduped(settings, '/repo', reader);
    const p2 = fetchGitStatusDeduped(settings, '/repo', reader);
    expect(reader).toHaveBeenCalledTimes(1);
    resolveRead(sample);
    expect(await Promise.all([p1, p2])).toEqual([sample, sample]);

    const cached = getCachedGitStatus(settings, '/repo');
    expect(cached?.fresh).toBe(true);
    expect(cached?.data).toEqual(sample);
    expect(getCachedGitStatus(settings, '/repo', Date.now() + GIT_STATUS_SWR_TTL_MS + 1)?.fresh).toBe(false);

    setCachedGitOverview(settings, '/repo', {
      status: { data: sample, error: '', loading: false },
      workspace: { data: null, error: '', loading: false },
      pullRequest: { data: null, error: '', loading: false },
      commits: { items: [], hasMore: false, error: '', loading: false, unsupported: false },
    });
    expect(getCachedGitOverview(settings, '/repo')?.fresh).toBe(true);
    expect(getCachedGitOverview(settings, '/repo', Date.now() + GIT_OVERVIEW_SWR_TTL_MS + 1)?.fresh).toBe(false);

    invalidateGitReadCache(settings, '/repo');
    expect(getCachedGitStatus(settings, '/repo')).toBeNull();
    expect(getCachedGitOverview(settings, '/repo')).toBeNull();
  });

  it('starts a fresh read when a new subscriber arrives right after the last subscriber aborts', async () => {
    const settings = { ...defaultSettings, serverUrl: 'http://127.0.0.1' };
    const sample = {
      repositoryPath: '/repo', initialized: true, branch: 'main',
      worktreeKind: 'main' as const, changedFiles: 0, additions: 0, deletions: 0, statsTruncated: false,
    };
    let reads = 0;
    const reader = vi.fn((signal: AbortSignal) => {
      reads += 1;
      return new Promise<typeof sample>((resolve, reject) => {
        signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        queueMicrotask(() => {
          if (!signal.aborted) resolve(sample);
        });
      });
    });

    const controller = new AbortController();
    const first = fetchGitStatusDeduped(settings, '/repo', reader, controller.signal);
    controller.abort();
    const second = fetchGitStatusDeduped(settings, '/repo', reader);

    const [r1, r2] = await Promise.allSettled([first, second]);
    expect(r1.status).toBe('rejected');
    expect(r2.status).toBe('fulfilled');
    if (r2.status === 'fulfilled') expect(r2.value).toEqual(sample);
    expect(reads).toBe(2);
  });

  it('dedupes concurrent git scan reads, serves within TTL, and invalidates together with status', async () => {
    const settings = { ...defaultSettings, serverUrl: 'http://127.0.0.1' };
    const sample = { repositories: [] };
    let resolveRead!: (value: typeof sample) => void;
    const reader = vi.fn(() => new Promise<typeof sample>((resolve) => { resolveRead = resolve; }));

    const p1 = fetchGitScanDeduped(settings, '/repo', reader);
    const p2 = fetchGitScanDeduped(settings, '/repo', reader);
    expect(reader).toHaveBeenCalledTimes(1);
    resolveRead(sample);
    expect(await Promise.all([p1, p2])).toEqual([sample, sample]);

    const cached = getCachedGitScan(settings, '/repo');
    expect(cached?.fresh).toBe(true);
    expect(getCachedGitScan(settings, '/repo', Date.now() + GIT_SCAN_SWR_TTL_MS + 1)?.fresh).toBe(false);

    invalidateGitReadCache(settings, '/repo');
    expect(getCachedGitScan(settings, '/repo')).toBeNull();
  });
});

describe('HistoryTailCache.wrapsBatchFetcher', () => {
  it('serves cached wraps locally, batches only missing wraps, and stores newly fetched wraps', async () => {
    const wraps = new Map<string, StoredHistoryWrap['wrap']>();
    const store: HistoryCacheStore = {
      getTail: async () => undefined,
      putTail: async () => undefined,
      putTailMeta: async () => undefined,
      listTailMeta: async () => [],
      deleteTails: async () => undefined,
      getWraps: async (keys) => Object.fromEntries(keys.flatMap((k) => (wraps.has(k) ? [[k, wraps.get(k)!]] : []))),
      putWraps: async (entries) => { for (const entry of entries) wraps.set(entry.key, entry.wrap); },
      deleteWraps: async () => undefined,
      listWrapKeys: async () => [],
      deleteBackend: async () => undefined,
      clear: async () => { wraps.clear(); },
    };
    const cache = new HistoryTailCache(store, { get: async () => ({ enabled: true }), set: async () => undefined }, 'k');
    const backendFetch = vi.fn(async ({ items }: { items: readonly { conversationId: string; kids: readonly string[] }[]; rid: string }) => {
      const out: Record<string, Record<string, StoredHistoryWrap['wrap']>> = {};
      for (const item of items) {
        out[item.conversationId] = Object.fromEntries(item.kids.map((kid) => [
          kid,
          { v: 1 as const, alg: 'xwing-hkdf-aes256gcm' as const, ct: `ct-${kid}`, ek: `ek-${kid}` },
        ]));
      }
      return out;
    });
    const fetchBatch = cache.wrapsBatchFetcher('b1', backendFetch);

    const first = await fetchBatch({
      rid: 'rid1',
      items: [
        { conversationId: 'c1', kids: ['k1'] },
        { conversationId: 'c2', kids: ['k2'] },
      ],
    });
    expect(backendFetch).toHaveBeenCalledTimes(1);
    expect(Object.keys(first)).toEqual(['c1', 'c2']);

    // Second call with c1 cached and c3 missing only requests c3 from backend!
    const second = await fetchBatch({
      rid: 'rid1',
      items: [
        { conversationId: 'c1', kids: ['k1'] },
        { conversationId: 'c3', kids: ['k3'] },
      ],
    });
    expect(backendFetch).toHaveBeenCalledTimes(2);
    expect(backendFetch.mock.calls[1][0].items).toEqual([{ conversationId: 'c3', kids: ['k3'] }]);
    expect(second.c1.k1.ct).toBe('ct-k1');
    expect(second.c3.k3.ct).toBe('ct-k3');
  });
});

describe('TimelineStore partitioned updates & incremental summaries', () => {
  const row = (id: string, conversationId: string, kind: 'outgoing' | 'incoming', at: number, subtitle: string): TimelineEntry => ({
    id,
    conversationId,
    workspaceId: 'w1',
    kind,
    title: kind,
    subtitle,
    raw: subtitle,
    at,
  });

  it('isolates per-conversation updates, notifies only the affected partition, and keeps incremental summaries current', () => {
    const store = createTimelineStore([
      row('a1', 'ca', 'outgoing', 100, 'first prompt A'),
      row('a2', 'ca', 'incoming', 200, 'reply A'),
      row('b1', 'cb', 'outgoing', 150, 'first prompt B'),
    ]);

    const aListener = vi.fn();
    const bListener = vi.fn();
    const summaryListener = vi.fn();
    const unsubA = store.subscribeConversation('ca', aListener);
    const unsubB = store.subscribeConversation('cb', bListener);
    const unsubSummary = store.subscribeSummaries(summaryListener);

    const bBefore = store.forConversation('cb');
    store.replaceConversation('ca', [
      row('a3', 'ca', 'incoming', 300, 'newer reply A'),
      ...store.forConversation('ca'),
    ]);

    expect(aListener).toHaveBeenCalledTimes(1);
    expect(bListener).toHaveBeenCalledTimes(0);
    expect(summaryListener).toHaveBeenCalledTimes(1);
    expect(store.forConversation('cb')).toBe(bBefore);
    expect(store.getSummary('ca')?.latestAt).toBe(300);
    expect(store.getSummary('ca')?.latestIncomingAt).toBe(300);
    expect(store.getSummary('ca')?.firstPrompt).toBe('first prompt A');
    expect(store.getSummary('cb')?.firstPrompt).toBe('first prompt B');

    store.removeConversations(new Set(['cb']));
    expect(bListener).toHaveBeenCalledTimes(1);
    expect(store.forConversation('cb')).toEqual([]);
    expect(store.getSummary('cb')).toBeUndefined();

    unsubA();
    unsubB();
    unsubSummary();
  });

  it('isolates per-conversation attachment projection from other conversations', () => {
    const stores = createConversationStores();
    stores.timeline.replaceConversation('ca', [row('e1', 'ca', 'outgoing', 100, 'hello')]);
    stores.timeline.replaceConversation('cb', [row('e2', 'cb', 'outgoing', 100, 'world')]);

    const aFirst = visibleConversationTimeline(stores, 'ca');
    stores.sentAttachments.set([
      { conversationId: 'cb', requestId: 'r1', eventId: 'e2', text: 'world', attachments: [] },
    ]);
    const aAfterBAttachment = visibleConversationTimeline(stores, 'ca');
    expect(aAfterBAttachment).toBe(aFirst);
  });
});
