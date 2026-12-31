import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HISTORY_CACHE_FLUSH_DELAY_MS,
  HISTORY_CACHE_MAX_CONVERSATIONS,
  HISTORY_CACHE_TAIL_EVENTS,
  HistoryTailCache,
  type HistoryCacheStore,
  type HistoryTailMeta,
  type StoredHistoryTail,
  type StoredHistoryWrap,
} from '../../src/renderer/session/historyCache';
import type { HistoryWireEvent } from '@todex/protocol/historyEncryption';

function memoryStore() {
  const tails = new Map<string, StoredHistoryTail>();
  const metas = new Map<string, HistoryTailMeta>();
  const wraps = new Map<string, StoredHistoryWrap>();
  const inBackend = (key: string, backendId: string) => key.startsWith(`${backendId}\u0000`);
  const store: HistoryCacheStore = {
    getTail: async (key) => tails.get(key),
    putTail: async (tail, meta) => { tails.set(tail.key, tail); metas.set(meta.key, meta); },
    putTailMeta: async (meta) => { metas.set(meta.key, meta); },
    listTailMeta: async () => [...metas.values()],
    deleteTails: async (keys) => { for (const key of keys) { tails.delete(key); metas.delete(key); } },
    getWraps: async (keys) => Object.fromEntries(keys.flatMap((key) => (wraps.has(key) ? [[key, wraps.get(key)!.wrap]] : []))),
    putWraps: async (entries) => { for (const entry of entries) wraps.set(entry.key, entry); },
    deleteWraps: async (keys) => { for (const key of keys) wraps.delete(key); },
    listWrapKeys: async (backendId) => [...wraps.keys()].filter((key) => inBackend(key, backendId)),
    deleteBackend: async (backendId) => {
      for (const map of [tails, metas, wraps]) for (const key of [...map.keys()]) if (inBackend(key, backendId)) map.delete(key);
    },
    clear: async () => { tails.clear(); metas.clear(); wraps.clear(); },
  };
  return { store, tails, metas, wraps };
}

function settingsStore(initial?: unknown) {
  const values = new Map<string, unknown>(initial === undefined ? [] : [['cache', initial]]);
  return { get: async (key: string) => values.get(key), set: async (key: string, value: unknown) => { values.set(key, value); }, values };
}

const encrypted = (sequence: number, extra: Record<string, unknown> = {}): HistoryWireEvent => ({
  conversationId: 'c', eventId: `e${sequence}`, sequence, type: 'message.delta',
  payload: { $enc: { v: 1, kid: 'k1', c: 'cid', n: sequence, s: `sum${sequence}`, f: `full${sequence}`, ...extra } },
});
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => encrypted(from + index));

function setup(initialSettings?: unknown) {
  const memory = memoryStore();
  const settings = settingsStore(initialSettings);
  const cache = new HistoryTailCache(memory.store, settings, 'cache');
  cache.setRecipientResolver(async (backendId) => (backendId === 'b-norid' ? undefined : 'rid1'));
  return { cache, settings, ...memory };
}
const storedSequences = (tails: Map<string, StoredHistoryTail>, key = 'b\u0000rid1\u0000c') => tails.get(key)?.events.map((event) => event.sequence);

describe('history tail cache', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('starts a tail only from a history window and extends it with later events', async () => {
    const { cache, tails } = setup();
    cache.capture('b', 'c', [encrypted(5)], undefined);
    await cache.flushAll();
    expect(tails.size).toBe(0);
    cache.capture('b', 'c', range(1, 3), undefined, { start: true });
    cache.capture('b', 'c', [encrypted(4)], undefined);
    await cache.flushAll();
    expect(storedSequences(tails)).toEqual([1, 2, 3, 4]);
  });

  it('starts a tail from live events that begin the journal', async () => {
    const { cache, tails } = setup();
    cache.capture('b', 'c', [encrypted(1)], undefined);
    cache.capture('b', 'c', [encrypted(2)], undefined);
    await cache.flushAll();
    expect(storedSequences(tails)).toEqual([1, 2]);
  });

  it('writes after the quiet delay, keeping only summary ciphertext and referenced frames', async () => {
    const { cache, tails } = setup();
    const framed = encrypted(2, { fr: { s: 'frame-a' } });
    cache.capture('b', 'c', [encrypted(1), framed], { 'frame-a': { kid: 'k1' }, 'frame-b': { kid: 'k1' } }, { start: true });
    expect(tails.size).toBe(0);
    await vi.advanceTimersByTimeAsync(HISTORY_CACHE_FLUSH_DELAY_MS);
    const tail = tails.get('b\u0000rid1\u0000c')!;
    expect(tail.events.map((event) => (event.payload as { $enc: Record<string, unknown> }).$enc.f)).toEqual([undefined, undefined]);
    expect(tail.frames).toEqual({ 'frame-a': { kid: 'k1' } });
  });

  it('keeps the newest contiguous run, at most one window', async () => {
    const { cache, tails } = setup();
    cache.capture('b', 'c', range(1, 10), undefined, { start: true });
    cache.capture('b', 'c', [encrypted(12), encrypted(13)], undefined);
    await cache.flushAll();
    expect(storedSequences(tails)).toEqual([12, 13]);
    cache.capture('b', 'c', range(14, 14 + HISTORY_CACHE_TAIL_EVENTS), undefined);
    await cache.flushAll();
    const kept = storedSequences(tails)!;
    expect(kept).toHaveLength(HISTORY_CACHE_TAIL_EVENTS);
    expect(kept.at(-1)).toBe(14 + HISTORY_CACHE_TAIL_EVENTS);
  });

  it('never stores plaintext and drops what it held for that conversation', async () => {
    const { cache, tails } = setup();
    cache.capture('b', 'c', range(1, 2), undefined, { start: true });
    await cache.flushAll();
    expect(tails.size).toBe(1);
    cache.capture('b', 'c', [{ conversationId: 'c', sequence: 3, payload: { content: 'plain' } }], undefined);
    await vi.runAllTimersAsync();
    cache.capture('b', 'c', range(4, 5), undefined, { start: true });
    await cache.flushAll();
    expect(tails.size).toBe(0);
  });

  it('writes nothing without this device key', async () => {
    const { cache, tails } = setup();
    cache.capture('b-norid', 'c', range(1, 2), undefined, { start: true });
    await cache.flushAll();
    expect(tails.size).toBe(0);
  });

  it('reads a stored tail, which later events then extend', async () => {
    const first = setup();
    first.cache.capture('b', 'c', range(1, 3), undefined, { start: true });
    await first.cache.flushAll();
    const reopened = new HistoryTailCache(first.store, settingsStore(), 'cache');
    reopened.setRecipientResolver(async () => 'rid1');
    expect((await reopened.read('b', 'c'))?.events.map((event) => event.sequence)).toEqual([1, 2, 3]);
    reopened.capture('b', 'c', [encrypted(4)], undefined);
    await reopened.flushAll();
    expect(storedSequences(first.tails)).toEqual([1, 2, 3, 4]);
    // Another device key reads nothing.
    reopened.setRecipientResolver(async () => 'rid2');
    expect(await reopened.read('b', 'c')).toBeNull();
  });

  it('refuses a stored tail with a hole in it', async () => {
    const { cache, store } = setup();
    await store.putTail({ key: 'b\u0000rid1\u0000c', events: [encrypted(1), encrypted(3)], frames: {} },
      { key: 'b\u0000rid1\u0000c', backendId: 'b', rid: 'rid1', conversationId: 'c', firstSequence: 1, lastSequence: 3, savedAt: 0, usedAt: 0, bytes: 1 });
    expect(await cache.read('b', 'c')).toBeNull();
  });

  it('evicts the least recently used conversations beyond the limit', async () => {
    const { cache, tails } = setup();
    for (let index = 0; index <= HISTORY_CACHE_MAX_CONVERSATIONS; index += 1) {
      vi.setSystemTime(1_000 + index);
      cache.capture('b', `c${index}`, range(1, 1), undefined, { start: true });
      await cache.flushAll();
    }
    expect(tails.size).toBe(HISTORY_CACHE_MAX_CONVERSATIONS);
    expect(tails.has('b\u0000rid1\u0000c0')).toBe(false);
  });

  it('forgets a conversation, a backend, and conversations its list no longer has', async () => {
    const { cache, tails, wraps } = setup();
    for (const [backend, conversation] of [['b', 'c1'], ['b', 'c2'], ['b', 'c3'], ['other', 'c1']]) {
      cache.capture(backend, conversation, range(1, 1), undefined, { start: true });
    }
    await cache.flushAll();
    await cache.wrapsFetcher('b', async () => ({ k1: { rid: 'rid1', kemCt: 'x', wrapped: 'y' } }))({ conversationId: 'c1', kids: ['k1'], rid: 'rid1' });
    await vi.runAllTimersAsync();
    expect(wraps.size).toBe(1);
    await cache.forgetConversation('b', 'c1');
    expect([...tails.keys()].sort()).toEqual(['b\u0000rid1\u0000c2', 'b\u0000rid1\u0000c3', 'other\u0000rid1\u0000c1']);
    expect(wraps.size).toBe(0);
    await cache.retainConversations('b', new Set(['c2']));
    expect([...tails.keys()].sort()).toEqual(['b\u0000rid1\u0000c2', 'other\u0000rid1\u0000c1']);
    await cache.forgetBackend('b');
    expect([...tails.keys()]).toEqual(['other\u0000rid1\u0000c1']);
  });

  it('answers stored wraps without a round trip and stores fetched ones', async () => {
    const { cache } = setup();
    const wrap = { rid: 'rid1', kemCt: 'x', wrapped: 'y' };
    const fetch = vi.fn(async (request: { kids: string[] }) => Object.fromEntries(request.kids.map((kid) => [kid, wrap])));
    const fetcher = cache.wrapsFetcher('b', fetch);
    await expect(fetcher({ conversationId: 'c', kids: ['k1'], rid: 'rid1' })).resolves.toEqual({ k1: wrap });
    await vi.runAllTimersAsync();
    await expect(fetcher({ conversationId: 'c', kids: ['k1', 'k2'], rid: 'rid1' })).resolves.toEqual({ k1: wrap, k2: wrap });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch.mock.calls[1][0].kids).toEqual(['k2']);
  });

  it('stores nothing and clears everything once switched off', async () => {
    const { cache, tails, settings } = setup();
    cache.capture('b', 'c', range(1, 2), undefined, { start: true });
    await cache.flushAll();
    await cache.setEnabled(false);
    expect(tails.size).toBe(0);
    expect(settings.values.get('cache')).toEqual({ enabled: false });
    cache.capture('b', 'c', range(1, 2), undefined, { start: true });
    await cache.flushAll();
    expect(tails.size).toBe(0);
    const restarted = setup({ enabled: false }).cache;
    await restarted.read('b', 'c');
    expect(restarted.isEnabled()).toBe(false);
  });
});

describe('history tail cache and private conversations', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('never stores an excluded conversation and drops what it already held', async () => {
    const { cache, tails } = setup();
    cache.capture('b', 'c', range(1, 2), undefined, { start: true });
    await cache.flushAll();
    expect(tails.size).toBe(1);
    cache.exclude('b', 'c');
    await vi.runAllTimersAsync();
    expect(tails.size).toBe(0);
    cache.capture('b', 'c', range(3, 4), undefined, { start: true });
    await cache.flushAll();
    expect(tails.size).toBe(0);
    expect(await cache.read('b', 'c')).toBeNull();
  });

  it('STORE-05: deduplicates concurrent read() and readOutline(), serves active outline from memory, and touches metadata without re-stringifying', async () => {
    const first = setup();
    first.cache.capture('b', 'c', range(1, 3), undefined, { start: true });
    first.cache.captureOutline('b', 'c', { sequences: [1, 3], events: [encrypted(1), encrypted(3)], frames: {} });
    await first.cache.flushAll();

    const getTailSpy = vi.fn(first.store.getTail);
    const touchSpy = vi.fn(async (key: string, usedAt: number) => {
      const existing = first.metas.get(key);
      if (existing) first.metas.set(key, { ...existing, usedAt });
    });
    const putMetaSpy = vi.fn(first.store.putTailMeta);
    const wrappedStore: HistoryCacheStore = {
      ...first.store,
      getTail: getTailSpy,
      touchTailMeta: touchSpy,
      putTailMeta: putMetaSpy,
    };
    const reopened = new HistoryTailCache(wrappedStore, settingsStore(), 'cache');
    reopened.setRecipientResolver(async () => 'rid1');

    // Concurrent cold read() + readOutline() share a single IDB getTail() call.
    const [tail, outline] = await Promise.all([
      reopened.read('b', 'c'),
      reopened.readOutline('b', 'c'),
    ]);
    expect(tail?.events.map((e) => e.sequence)).toEqual([1, 2, 3]);
    expect(outline?.sequences).toEqual([1, 3]);
    expect(getTailSpy).toHaveBeenCalledTimes(1);
    expect(touchSpy).toHaveBeenCalledTimes(1);
    expect(putMetaSpy).toHaveBeenCalledTimes(0);

    // Subsequent readOutline() hits the active in-memory buffer with zero IDB reads.
    const cachedOutline = await reopened.readOutline('b', 'c');
    expect(cachedOutline?.sequences).toEqual([1, 3]);
    expect(getTailSpy).toHaveBeenCalledTimes(1);
  });

  it('STORE-06: async eviction immediately removes oldest buffer and never drops a re-created buffer with the same key', async () => {
    const memory = memoryStore();
    let releaseSlowPut!: () => void;
    const slowPutGate = new Promise<void>((resolve) => { releaseSlowPut = resolve; });
    let slowOnce = true;
    const putTail = vi.fn(async (tail: StoredHistoryTail, meta: HistoryTailMeta) => {
      if (slowOnce && tail.key.endsWith('\u0000c0')) {
        slowOnce = false;
        await slowPutGate;
      }
      await memory.store.putTail(tail, meta);
    });
    const cache = new HistoryTailCache({ ...memory.store, putTail }, settingsStore(), 'cache');
    cache.setRecipientResolver(async () => 'rid1');

    // Fill MAX_BUFFERS (100) dirty buffers.
    for (let i = 0; i < HISTORY_CACHE_MAX_CONVERSATIONS; i += 1) {
      vi.setSystemTime(10_000 + i);
      cache.capture('b', `c${i}`, range(1, 1), undefined, { start: true });
    }
    // Opening 2 more conversations while c0's eviction flush is still pending must
    // evict c0 then c1 (not c0 twice).
    vi.setSystemTime(20_000);
    cache.capture('b', 'c100', range(1, 1), undefined, { start: true });
    vi.setSystemTime(20_001);
    cache.capture('b', 'c101', range(1, 1), undefined, { start: true });
    for (let tick = 0; tick < 6; tick += 1) await Promise.resolve();

    const flushedKeysBeforeRelease = putTail.mock.calls.map(([tail]) => tail.key);
    expect(flushedKeysBeforeRelease).toContain('b\u0000rid1\u0000c0');
    expect(flushedKeysBeforeRelease).toContain('b\u0000rid1\u0000c1');

    // Re-open c0 while its old eviction flush is still paused in putTail;
    // releasing the old flush must NOT overwrite or drop the newer c0 buffer.
    vi.setSystemTime(20_002);
    cache.capture('b', 'c0', range(1, 2), undefined, { start: true });
    releaseSlowPut();
    vi.setSystemTime(30_000);
    await cache.flushAll();
    expect(storedSequences(memory.tails, 'b\u0000rid1\u0000c0')).toEqual([1, 2]);
  });

  it('STORE-07 & STORE-08: retainConversations batches scans/deletes, prunes orphaned wraps, and usage includes wrap bytes', async () => {
    const memory = memoryStore();
    const listMetaSpy = vi.fn(memory.store.listTailMeta);
    const listWrapsSpy = vi.fn(memory.store.listWrapKeys);
    const deleteTailsSpy = vi.fn(memory.store.deleteTails);
    const deleteWrapsSpy = vi.fn(memory.store.deleteWraps);
    const wrapUsage = async () => {
      let bytes = 0;
      for (const entry of memory.wraps.values()) bytes += entry.key.length + JSON.stringify(entry.wrap).length;
      return { count: memory.wraps.size, bytes };
    };
    const cache = new HistoryTailCache({
      ...memory.store,
      listTailMeta: listMetaSpy,
      listWrapKeys: listWrapsSpy,
      deleteTails: deleteTailsSpy,
      deleteWraps: deleteWrapsSpy,
      wrapUsage,
    }, settingsStore(), 'cache');
    cache.setRecipientResolver(async () => 'rid1');

    for (const cid of ['c1', 'c2', 'c3', 'c4']) {
      cache.capture('b', cid, range(1, 1), undefined, { start: true });
    }
    await cache.flushAll();
    const wrap = { rid: 'rid1', kemCt: 'kem-data', wrapped: 'wrapped-dek' };
    // Add wraps for c1..c4 PLUS an orphaned wrap for c-orphan (whose tail was already evicted).
    await memory.store.putWraps(['c1', 'c2', 'c3', 'c4', 'c-orphan'].map((cid) => ({
      key: `b\u0000rid1\u0000${cid}\u0000k1`,
      wrap,
    })));

    const beforeUsage = await cache.usage();
    expect(beforeUsage.wraps).toBe(5);
    expect(beforeUsage.wrapBytes).toBeGreaterThan(0);
    expect(beforeUsage.bytes).toBe(beforeUsage.tailBytes + beforeUsage.wrapBytes);

    listMetaSpy.mockClear();
    listWrapsSpy.mockClear();
    deleteTailsSpy.mockClear();
    deleteWrapsSpy.mockClear();

    // Retain only c1: c2, c3, c4 tails + wraps AND c-orphan wrap are deleted in one batch.
    await cache.retainConversations('b', new Set(['c1']));
    expect(listMetaSpy).toHaveBeenCalledTimes(1);
    expect(listWrapsSpy).toHaveBeenCalledTimes(1);
    expect(deleteTailsSpy).toHaveBeenCalledTimes(1);
    expect(deleteWrapsSpy).toHaveBeenCalledTimes(1);
    expect([...memory.tails.keys()]).toEqual(['b\u0000rid1\u0000c1']);
    expect([...memory.wraps.keys()]).toEqual(['b\u0000rid1\u0000c1\u0000k1']);
  });

  it('STORE-05: clearAll() during in-flight read() discards stale read result and clears independent pendingOutlines', async () => {
    const first = setup();
    first.cache.capture('b', 'c1', range(1, 2), undefined, { start: true });
    await first.cache.flushAll();

    let releaseRead!: () => void;
    const gate = new Promise<void>((resolve) => { releaseRead = resolve; });
    const reopened = new HistoryTailCache({
      ...first.store,
      getTail: async (key) => {
        // Capture the stored tail BEFORE clearAll() wipes the backing store,
        // then pause delivery until after clearAll() completes.
        const snapshot = await first.store.getTail(key);
        await gate;
        return snapshot;
      },
    }, settingsStore(), 'cache');
    reopened.setRecipientResolver(async () => 'rid1');

    // Add an independent pending outline (no tail buffer exists yet).
    reopened.captureOutline('b', 'orphan-outline', { sequences: [1], events: [encrypted(1)], frames: {} });

    const inFlightRead = reopened.read('b', 'c1');
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    await reopened.clearAll();
    releaseRead();
    expect(await inFlightRead).toBeNull();
    // Stale read must NOT repopulate buffer or re-persist on flushAll().
    await reopened.flushAll();
    expect(first.tails.size).toBe(0);
    // Independent pendingOutline was cleared by clearAll().
    reopened.capture('b', 'orphan-outline', range(1, 1), undefined, { start: true });
    await reopened.flushAll();
    expect(first.tails.get('b\u0000rid1\u0000orphan-outline')?.outline).toBeUndefined();
  });

  it('STORE-05: readOutline re-checks recipient id after async getTail and rejects stale rid', async () => {
    const first = setup();
    first.cache.capture('b', 'c1', range(1, 2), undefined, { start: true });
    first.cache.captureOutline('b', 'c1', { sequences: [1], events: [encrypted(1)], frames: {} });
    await first.cache.flushAll();

    let currentRid = 'rid1';
    let releaseRead!: () => void;
    const gate = new Promise<void>((resolve) => { releaseRead = resolve; });
    const reopened = new HistoryTailCache({
      ...first.store,
      getTail: async (key) => {
        const snapshot = await first.store.getTail(key);
        await gate;
        return snapshot;
      },
    }, settingsStore(), 'cache');
    reopened.setRecipientResolver(async () => currentRid);

    const outlinePromise = reopened.readOutline('b', 'c1');
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    currentRid = 'rid2';
    releaseRead();
    expect(await outlinePromise).toBeNull();
  });

  it('STORE-06: 120+ rapid dirty evictions queue without dropping, fast reopen adopts unsaved events, and persistent failures back off cleanly', async () => {
    const memory = memoryStore();
    let activePuts = 0;
    let peakPuts = 0;
    const persistedIds = new Set<string>();
    const cache = new HistoryTailCache({
      ...memory.store,
      putTail: async (tail, meta) => {
        activePuts += 1;
        peakPuts = Math.max(peakPuts, activePuts);
        await Promise.resolve();
        try {
          persistedIds.add(meta.conversationId);
          await memory.store.putTail(tail, meta);
        } finally {
          activePuts -= 1;
        }
      },
    }, settingsStore(), 'cache');
    cache.setRecipientResolver(async () => 'rid1');

    // Capture 125 dirty conversations (> MAX_BUFFERS + 16), triggering 25 evictions.
    for (let i = 0; i < 125; i += 1) {
      vi.setSystemTime(10_000 + i);
      cache.capture('b', `bulk-${i}`, range(1, 1), undefined, { start: true });
    }
    await cache.flushAll();
    // Every single one of the 125 dirty buffers was flushed (zero silent drops past 16).
    expect(persistedIds.size).toBe(125);

    // Fast reopen of an evicted dirty buffer WHILE ITS FLUSH IS ACTUALLY BLOCKED
    // INSIDE putTail() (so evicted.dirty is already false!) still adopts [1, 2]
    // before adding event 3, never losing [1, 2].
    const mem2 = memoryStore();
    let releaseSlow!: () => void;
    const slowGate = new Promise<void>((resolve) => { releaseSlow = resolve; });
    let enteredSlowPut = false;
    const cache2 = new HistoryTailCache({
      ...mem2.store,
      putTail: async (tail, meta) => {
        if (meta.conversationId === 'reopen-0' && tail.events.length === 2) {
          enteredSlowPut = true;
          await slowGate;
        }
        await mem2.store.putTail(tail, meta);
      },
    }, settingsStore(), 'cache');
    cache2.setRecipientResolver(async () => 'rid1');
    for (let i = 0; i < HISTORY_CACHE_MAX_CONVERSATIONS; i += 1) {
      vi.setSystemTime(20_000 + i);
      cache2.capture('b', `reopen-${i}`, range(1, i === 0 ? 2 : 1), undefined, { start: true });
    }
    // Evict reopen-0 (unsaved [1, 2]) and let flushBuffer advance all the way into putTail().
    vi.setSystemTime(30_000);
    cache2.capture('b', 'reopen-extra', range(1, 1), undefined, { start: true });
    for (let i = 0; i < 10 && !enteredSlowPut; i += 1) await Promise.resolve();
    expect(enteredSlowPut).toBe(true);
    // Now reopen reopen-0 with event 3 while putTail([1, 2]) is still suspended.
    vi.setSystemTime(30_001);
    cache2.capture('b', 'reopen-0', [encrypted(3)], undefined, { start: true });
    releaseSlow();
    await cache2.flushAll();
    expect(storedSequences(mem2.tails, 'b\u0000rid1\u0000reopen-0')).toEqual([1, 2, 3]);

    // Evicted buffer whose first putTail fails is retained and retried with bounded backoff.
    const mem3 = memoryStore();
    let evictedAttempts = 0;
    let evictedPersisted = false;
    const cache3 = new HistoryTailCache({
      ...mem3.store,
      putTail: async (tail, meta) => {
        if (meta.conversationId === 'evict-retry-0') {
          evictedAttempts += 1;
          if (evictedAttempts === 1) throw new Error('transient idb error');
          evictedPersisted = true;
        }
        await mem3.store.putTail(tail, meta);
      },
    }, settingsStore(), 'cache');
    cache3.setRecipientResolver(async () => 'rid1');
    for (let i = 0; i < HISTORY_CACHE_MAX_CONVERSATIONS; i += 1) {
      vi.setSystemTime(40_000 + i);
      cache3.capture('b', `evict-retry-${i}`, range(1, 1), undefined, { start: true });
    }
    vi.setSystemTime(50_000);
    cache3.capture('b', 'evict-retry-extra', range(1, 1), undefined, { start: true });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(evictedAttempts).toBe(2);
    expect(evictedPersisted).toBe(true);

    // Discarding an evicted buffer during its backoff wait (via same-key fast reopen
    // or forgetConversation/clearAll) immediately removes it from evicting/evictionQueue
    // and cancels its retry timer with no retained references.
    const memBackoff = memoryStore();
    let failBackoffFirst = true;
    const cacheBackoff = new HistoryTailCache({
      ...memBackoff.store,
      putTail: async (tail, meta) => {
        if (meta.conversationId === 'backoff-0' && failBackoffFirst) {
          failBackoffFirst = false;
          throw new Error('transient backoff failure');
        }
        await memBackoff.store.putTail(tail, meta);
      },
    }, settingsStore(), 'cache');
    cacheBackoff.setRecipientResolver(async () => 'rid1');
    for (let i = 0; i < HISTORY_CACHE_MAX_CONVERSATIONS; i += 1) {
      vi.setSystemTime(60_000 + i);
      cacheBackoff.capture('b', `backoff-${i}`, range(1, 1), undefined, { start: true });
    }
    vi.setSystemTime(70_000);
    cacheBackoff.capture('b', 'backoff-extra', range(1, 1), undefined, { start: true });
    // Let the first eviction attempt fail and enter the 5s backoff timer.
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    const internalBackoff = cacheBackoff as unknown as { evicting: Set<unknown>; evictionQueue: unknown[] };
    expect(internalBackoff.evicting.size).toBe(1);
    const [oldEvictedBackoff0] = [...internalBackoff.evicting];
    // Reopen backoff-0 during its backoff wait: adopts [1], adds [2], and immediately removes oldBackoff0 from evicting/evictionQueue.
    vi.setSystemTime(70_001);
    cacheBackoff.capture('b', 'backoff-0', [encrypted(2)], undefined, { start: true });
    expect(internalBackoff.evicting.has(oldEvictedBackoff0)).toBe(false);
    expect(internalBackoff.evictionQueue.includes(oldEvictedBackoff0)).toBe(false);
    await cacheBackoff.flushAll();
    expect(storedSequences(memBackoff.tails, 'b\u0000rid1\u0000backoff-0')).toEqual([1, 2]);
    // Also verify clearAll() during a fresh backoff wait synchronously empties evicting & evictionQueue.
    failBackoffFirst = true;
    vi.setSystemTime(80_000);
    cacheBackoff.capture('b', 'backoff-clear-trigger', range(1, 1), undefined, { start: true });
    for (let i = 0; i < 8; i += 1) await Promise.resolve();
    await cacheBackoff.clearAll();
    expect(internalBackoff.evicting.size).toBe(0);
    expect(internalBackoff.evictionQueue.length).toBe(0);

    // Missing recipient applies bounded backoff instead of spinning every 5s forever.
    let ridLookups = 0;
    const noRidCache = new HistoryTailCache(memoryStore().store, settingsStore(), 'cache');
    noRidCache.setRecipientResolver(async () => {
      ridLookups += 1;
      return undefined;
    });
    noRidCache.capture('b', 'no-rid', range(1, 1), undefined, { start: true });
    await vi.advanceTimersByTimeAsync(150_000);
    expect(ridLookups).toBe(4);

    // Persistent write failure caps auto-retries instead of spinning every 5s forever.
    let failCount = 0;
    const failingCache = new HistoryTailCache({
      ...memoryStore().store,
      putTail: async () => {
        failCount += 1;
        throw new Error('quota exceeded');
      },
    }, settingsStore(), 'cache');
    failingCache.setRecipientResolver(async () => 'rid1');
    failingCache.capture('b', 'failing', range(1, 1), undefined, { start: true });
    // Advance well past 5s + 5s + 10s + 20s + 100s; auto-retries must stop after initial + 3 retries = 4 attempts.
    await vi.advanceTimersByTimeAsync(150_000);
    expect(failCount).toBe(4);
  });

  it('STORE-06: discarding 4 in-flight eviction flushes before flushAll() keeps eviction concurrency <= 4 and retries failed 5th eviction', async () => {
    const memory = memoryStore();
    const gates: Array<() => void> = [];
    let activeEvictedPuts = 0;
    let peakEvictedPuts = 0;
    let fifthAttempts = 0;
    let fifthPersisted = false;
    const evictedIds = new Set(['ev-0', 'ev-1', 'ev-2', 'ev-3', 'ev-4']);

    const cache = new HistoryTailCache({
      ...memory.store,
      putTail: async (tail, meta) => {
        if (evictedIds.has(meta.conversationId)) {
          activeEvictedPuts += 1;
          peakEvictedPuts = Math.max(peakEvictedPuts, activeEvictedPuts);
          try {
            if (meta.conversationId !== 'ev-4') {
              await new Promise<void>((resolve) => { gates.push(resolve); });
            } else {
              fifthAttempts += 1;
              if (fifthAttempts === 1) throw new Error('transient 5th eviction failure');
              fifthPersisted = true;
            }
            await memory.store.putTail(tail, meta);
          } finally {
            activeEvictedPuts -= 1;
          }
          return;
        }
        await memory.store.putTail(tail, meta);
      },
    }, settingsStore(), 'cache');
    cache.setRecipientResolver(async () => 'rid1');

    // Fill 100 active buffers, then evict ev-0..ev-4 (5 dirty buffers):
    // ev-0..ev-3 block in putTail, ev-4 waits in evictionQueue.
    for (let i = 0; i < HISTORY_CACHE_MAX_CONVERSATIONS; i += 1) {
      vi.setSystemTime(10_000 + i);
      cache.capture('b', `ev-${i}`, range(1, 1), undefined, { start: true });
    }
    for (let i = 0; i < 5; i += 1) {
      vi.setSystemTime(20_000 + i);
      cache.capture('b', `new-${i}`, range(1, 1), undefined, { start: true });
    }
    for (let i = 0; i < 12 && gates.length < 4; i += 1) await Promise.resolve();
    expect(gates.length).toBe(4);
    expect(peakEvictedPuts).toBe(4);

    // Discard all 4 in-flight evicted buffers while they are still blocked in putTail(),
    // leaving ev-4 queued behind them.
    for (const cid of ['ev-0', 'ev-1', 'ev-2', 'ev-3']) {
      void cache.forgetConversation('b', cid);
    }
    // Calling flushAll() while ev-0..ev-3 are still blocked MUST NOT start ev-4 early
    // (eviction concurrency must stay <= 4).
    const flushing = cache.flushAll();
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
    expect(peakEvictedPuts).toBe(4);
    expect(fifthAttempts).toBe(0);

    // Release ev-0..ev-3: ev-4 runs via pumpEvictionQueue, fails once, and retains its backoff retry.
    for (const release of gates.splice(0, gates.length)) release();
    await flushing;
    expect(peakEvictedPuts).toBe(4);
    expect(fifthAttempts).toBeGreaterThanOrEqual(1);

    // Advance timers so ev-4's bounded backoff retry completes and persists.
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fifthPersisted).toBe(true);
    expect(peakEvictedPuts).toBe(4);
  });

  it('STORE-06: mutation arriving while a buffer is flushing is persisted by flushAll()', async () => {
    const memory = memoryStore();
    let releaseFirstPut!: () => void;
    const gate = new Promise<void>((resolve) => { releaseFirstPut = resolve; });
    let puts = 0;
    const cache = new HistoryTailCache({
      ...memory.store,
      putTail: async (tail, meta) => {
        puts += 1;
        if (puts === 1) await gate;
        await memory.store.putTail(tail, meta);
      },
    }, settingsStore(), 'cache');
    cache.setRecipientResolver(async () => 'rid1');

    cache.capture('b', 'c1', [encrypted(1)], undefined, { start: true });
    const firstFlush = cache.flushAll();
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    // Event 2 arrives while snapshot A (event 1) is still being written to IDB.
    cache.capture('b', 'c1', [encrypted(2)], undefined);
    const secondFlush = cache.flushAll();
    releaseFirstPut();
    await Promise.all([firstFlush, secondFlush]);
    expect(storedSequences(memory.tails, 'b\u0000rid1\u0000c1')).toEqual([1, 2]);
  });

  it('STORE-07 & STORE-08: stale wrap fetches after clearAll do not write back, retain preserves children & multi-recipient & cross-backend same ID, and wrap writes notify listeners', async () => {
    const memory = memoryStore();
    const wrapUsage = async () => {
      let bytes = 0;
      for (const entry of memory.wraps.values()) bytes += entry.key.length + JSON.stringify(entry.wrap).length;
      return { count: memory.wraps.size, bytes };
    };
    const cache = new HistoryTailCache({ ...memory.store, wrapUsage }, settingsStore(), 'cache');
    cache.setRecipientResolver(async () => 'rid1');
    const listener = vi.fn();
    cache.subscribe(listener);

    const wrap = { rid: 'rid1', kemCt: 'k', wrapped: 'w' };
    // Stale wrap fetch started before clearAll() must not write back after clearAll().
    let releaseWrapFetch!: () => void;
    const wrapGate = new Promise<void>((resolve) => { releaseWrapFetch = resolve; });
    const fetcher = cache.wrapsFetcher('b1', async () => {
      await wrapGate;
      return { k1: wrap };
    });
    const pendingWrap = fetcher({ conversationId: 'c1', kids: ['k1'], rid: 'rid1' });
    await Promise.resolve();
    await cache.clearAll();
    releaseWrapFetch();
    await pendingWrap;
    await vi.runAllTimersAsync();
    expect(memory.wraps.size).toBe(0);

    // Fresh wrap fetch persists and notifies usage subscribers.
    listener.mockClear();
    const freshFetcher = cache.wrapsFetcher('b1', async () => ({ k1: wrap }));
    await freshFetcher({ conversationId: 'wrap-only', kids: ['k1'], rid: 'rid1' });
    await vi.advanceTimersByTimeAsync(150);
    expect(listener).toHaveBeenCalled();
    const usage = await cache.usage();
    expect(usage.conversations).toBe(0);
    expect(usage.wraps).toBe(1);
    expect(usage.bytes).toBeGreaterThan(0);

    // Multi-recipient, child conversation, and cross-backend same conversationId isolation.
    await memory.store.putWraps([
      { key: 'b1\u0000rid1\u0000child-1\u0000k1', wrap },
      { key: 'b1\u0000rid2\u0000child-1\u0000k1', wrap },
      { key: 'b1\u0000rid1\u0000gone-child\u0000k1', wrap },
      { key: 'b2\u0000rid1\u0000gone-child\u0000k1', wrap },
    ]);
    // Retain complete list including live child-1 and wrap-only, excluding gone-child on b1.
    await cache.retainConversations('b1', new Set(['child-1', 'wrap-only']));
    expect([...memory.wraps.keys()].sort()).toEqual([
      'b1\u0000rid1\u0000child-1\u0000k1',
      'b1\u0000rid1\u0000wrap-only\u0000k1',
      'b1\u0000rid2\u0000child-1\u0000k1',
      'b2\u0000rid1\u0000gone-child\u0000k1',
    ]);

    // First-time wrap fetch (no prior local buffer/tail/wrap) racing with retainConversations
    // for a removed conversation must NOT write back after retainConversations completes.
    let releaseFirstWrap!: () => void;
    const firstWrapGate = new Promise<void>((resolve) => { releaseFirstWrap = resolve; });
    const firstWrapFetcher = cache.wrapsFetcher('b1', async () => {
      await firstWrapGate;
      return { k1: wrap };
    });
    const inFlightFirstWrap = firstWrapFetcher({ conversationId: 'brand-new-deleted', kids: ['k1'], rid: 'rid1' });
    for (let i = 0; i < 4; i += 1) await Promise.resolve();
    await cache.retainConversations('b1', new Set(['child-1', 'wrap-only']));
    releaseFirstWrap();
    await inFlightFirstWrap;
    await vi.advanceTimersByTimeAsync(150);
    expect(memory.wraps.has('b1\u0000rid1\u0000brand-new-deleted\u0000k1')).toBe(false);
  });

  it('STORE-07: cold read() racing with retainConversations() during blocked metadata scan does not resurrect a removed buffer', async () => {
    const first = setup();
    first.cache.capture('b1', 'c-gone', range(1, 2), undefined, { start: true });
    first.cache.capture('b1', 'c-keep', range(1, 2), undefined, { start: true });
    await first.cache.flushAll();

    let releaseMetaScan!: () => void;
    const metaScanGate = new Promise<void>((resolve) => { releaseMetaScan = resolve; });
    let releaseColdRead!: () => void;
    const coldReadGate = new Promise<void>((resolve) => { releaseColdRead = resolve; });
    let metaScanStarted = false;
    let coldReadStarted = false;

    const reopened = new HistoryTailCache({
      ...first.store,
      listTailMeta: async () => {
        metaScanStarted = true;
        const metas = await first.store.listTailMeta();
        await metaScanGate;
        return metas;
      },
      getTail: async (key) => {
        coldReadStarted = true;
        const tail = await first.store.getTail(key);
        await coldReadGate;
        return tail;
      },
    }, settingsStore(), 'cache');
    reopened.setRecipientResolver(async () => 'rid1');

    // Start retainConversations (paused inside listTailMeta) AND a cold read for c-gone.
    const retainPromise = reopened.retainConversations('b1', new Set(['c-keep']));
    for (let i = 0; i < 6 && !metaScanStarted; i += 1) await Promise.resolve();
    expect(metaScanStarted).toBe(true);

    const coldReadPromise = reopened.read('b1', 'c-gone');
    for (let i = 0; i < 6 && !coldReadStarted; i += 1) await Promise.resolve();
    expect(coldReadStarted).toBe(true);

    // Cold read returns while retainConversations is still paused in listTailMeta.
    releaseColdRead();
    await coldReadPromise;
    // Now retainConversations finishes its scan + delete: any active buffer created during
    // the scan MUST be dropped and never re-persisted on flushAll().
    releaseMetaScan();
    await retainPromise;

    reopened.capture('b1', 'c-gone', [encrypted(3)], undefined);
    await reopened.flushAll();
    expect(first.tails.has('b1\u0000rid1\u0000c-gone')).toBe(false);
    expect(first.tails.has('b1\u0000rid1\u0000c-keep')).toBe(true);
  });
});
