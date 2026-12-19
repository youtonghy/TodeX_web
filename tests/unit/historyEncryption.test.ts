import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import jsQR from 'jsqr';
import {
  HistoryContentStream,
  encodeHistoryWrappedKey,
  historyRecipientId,
  newHistorySegmentKey,
  sealHistoryContent,
  wrapHistoryKey,
  type HistorySegmentKey,
} from '@todex/protocol/historyCrypto';
import { encodeQrCode } from '@todex/protocol/qrCode';
import { recoveryQrPayload, recoverySeedFromWords } from '@todex/protocol/recoveryKey';
import { decodeBase64UrlBytes, encodeBase64Url } from '@todex/protocol/transportCrypto';
import type { ConversationManifest } from '@todex/protocol/v2';
import { buildChatRenderItems, isChatTimelineEntry } from '../../src/renderer/components/conversationTimeline';
import { historyErrorMessage, useHistoryEncryption, type HistoryEncryptionSession } from '../../src/renderer/session/useHistoryEncryption';
import type { TimelineEntry } from '../../src/renderer/session/helpers';
import { ProtocolCommandError } from '../../src/renderer/session/protocolCommands';
import { historyRecipientKeyPairFromSeed } from '@todex/protocol/historyCrypto';

const seeds = vi.hoisted(() => new Map<string, Uint8Array>());
vi.mock('../../src/renderer/lib/historyKeyStore', () => ({
  loadHistorySeed: vi.fn(async (id: string) => (seeds.has(id) ? Uint8Array.from(seeds.get(id)!) : null)),
  saveHistorySeed: vi.fn(async (id: string, seed: Uint8Array) => { seeds.set(id, Uint8Array.from(seed)); }),
  deleteHistorySeed: vi.fn(async (id: string) => { seeds.delete(id); }),
}));

let root: Root | undefined;
let container: HTMLDivElement | undefined;
beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React }); });
afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  root = undefined;
  seeds.clear();
});

const b64 = encodeBase64Url;
const json = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));

/** A backend stand-in for the §7 commands this client sends. */
function fakeBackend() {
  const state = { mode: 'e2e', epoch: 1, recipients: [] as Record<string, unknown>[], grants: [] as unknown[], myRid: undefined as string | undefined,
    myAccess: undefined as string | undefined, revokedDevices: [] as unknown[] };
  /** Commands other than `history.encryption.get` fail as for a revoked device. */
  let blocked = false;
  const revokedError = () => new ProtocolCommandError('[HISTORY_ACCESS_REVOKED] revoked', 'rejected', 'id', 'HISTORY_ACCESS_REVOKED');
  const revokedKeys = new Set<string>();
  let devicePublicKey: Uint8Array | null = null;
  const keys = new Map<string, HistorySegmentKey>();
  const wrapsFetched: string[][] = [];
  let gate: Promise<void> | null = null;
  let open: () => void = () => {};
  /** How the next `history.recovery.set` calls behave, in order. */
  const recoveryReplies: Array<'timeout' | 'wrong-rid'> = [];
  const sendCommand = vi.fn(async ({ type, payload }: { type: string; payload: Record<string, unknown> }) => {
    if (type === 'history.encryption.get') return { ...state };
    if (blocked) throw revokedError();
    if (type === 'history.recovery.set') {
      const reply = recoveryReplies.shift();
      if (reply === 'timeout') throw new Error('timed out');
      return { rid: reply === 'wrong-rid' ? 'rid_other' : b64(historyRecipientId(decodeBase64UrlBytes(payload.publicKey as string))) };
    }
    if (type === 'history.keys.list') return { items: [] };
    if (type === 'history.grant.fulfill') {
      if (payload.complete) state.grants = state.grants.map((grant) => ((grant as { grantId: string }).grantId === payload.grantId ? { ...(grant as object), status: 'fulfilled' } : grant));
      return { added: 0 };
    }
    if (type === 'history.recipient.register') {
      if (revokedKeys.has(payload.publicKey as string)) throw new ProtocolCommandError('[CONFLICT] recipient revoked', 'rejected', 'id', 'CONFLICT');
      devicePublicKey = decodeBase64UrlBytes(payload.publicKey as string);
      const rid = b64(historyRecipientId(devicePublicKey));
      state.myRid = rid;
      state.myAccess = 'active';
      state.recipients = [{ rid, kind: 'device', deviceId: 'dev_self', publicKey: payload.publicKey, addedAt: 'now', revokedAt: null }];
      return { rid };
    }
    if (type === 'history.keys.wraps') {
      wrapsFetched.push(payload.kids as string[]);
      if (gate) await gate;
      const wraps: Record<string, unknown> = {};
      for (const kid of payload.kids as string[]) {
        const key = keys.get(kid);
        if (key && devicePublicKey) wraps[kid] = encodeHistoryWrappedKey(wrapHistoryKey(key, devicePublicKey));
      }
      return { wraps };
    }
    if (type === 'history.keys.wrapsBatch') {
      const items = payload.items as Array<{ conversationId: string; kids: string[] }>;
      wrapsFetched.push(items.flatMap((item) => item.kids));
      if (gate) await gate;
      const wraps: Record<string, Record<string, unknown>> = {};
      for (const item of items) {
        const convWraps: Record<string, unknown> = {};
        for (const kid of item.kids) {
          const key = keys.get(kid);
          if (key && devicePublicKey) convWraps[kid] = encodeHistoryWrappedKey(wrapHistoryKey(key, devicePublicKey));
        }
        wraps[item.conversationId] = convWraps;
      }
      return { wraps };
    }
    throw new Error(`unexpected ${type}`);
  });
  return {
    state, sendCommand, wrapsFetched, revokedKeys, recoveryReplies,
    block(value: boolean) { blocked = value; },
    /** Wraps a key for this device later (a grant batch). */
    grant(key: HistorySegmentKey) { keys.set(b64(key.kid), key); },
    /** A DEK the backend wrapped for this device (or kept from it). */
    key(granted = true) {
      const key = newHistorySegmentKey();
      if (granted) keys.set(b64(key.kid), key);
      return key;
    },
    hold() { gate = new Promise((resolve) => { open = resolve; }); },
    releaseAll() { gate = null; open(); },
  };
}

async function mount(backend: ReturnType<typeof fakeBackend>, { supported = true, wrapsBatch = false, status = 'ready', onUnlocked = vi.fn(), autoGrantRecipients }: {
  supported?: boolean; wrapsBatch?: boolean; status?: string; onUnlocked?: (ids?: readonly string[]) => void; autoGrantRecipients?: (backendId: string) => ReadonlyMap<string, string>;
} = {}) {
  let api!: HistoryEncryptionSession;
  // One connected backend, b1, which is also the focused one.
  const backends = { b1: { connected: true, supported, wrapsBatch } };
  const sendCommand = (_backendId: string, message: { id: string; type: string; payload: Record<string, unknown> }, timeoutMs?: number) =>
    backend.sendCommand(message, timeoutMs);
  function Harness() {
    api = useHistoryEncryption({ backends, focusBackendId: 'b1', sendCommand, onUnlocked, autoGrantRecipients });
    return null;
  }
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  await act(async () => { root!.render(createElement(Harness)); });
  await act(async () => { await vi.waitFor(() => expect(api.view.status).toBe(status)); });
  // The session-wide API plus b1's settings actions.
  return () => ({ ...api, ...api.forBackend('b1'), keyRequired: () => api.keyRequired('b1') });
}

function encryptedEvent(key: HistorySegmentKey, sequence: number, envelope: Record<string, unknown>, content: Record<string, unknown>) {
  return {
    eventId: `evt_${sequence}`, conversationId: 'conv', sequence, time: '2026-10-06T00:00:00Z', type: 'message.delta',
    payload: { ...envelope, $enc: { v: 1, kid: b64(key.kid), c: 'conv', n: sequence,
      f: b64(sealHistoryContent(key, 'conv', HistoryContentStream.EventFull, sequence, json({ ...envelope, ...content }))) } },
  };
}

it('creates and registers this device key on connect, then decrypts pages and locks what it cannot open', async () => {
  const backend = fakeBackend();
  const api = await mount(backend);
  expect(seeds.has('b1')).toBe(true);
  expect(api().view.localRid).toBe(backend.state.myRid);
  expect(backend.sendCommand.mock.calls.map(([frame]) => frame.type)).toEqual(['history.encryption.get', 'history.recipient.register', 'history.encryption.get']);

  const granted = backend.key();
  const foreign = backend.key(false);
  const page = {
    conversationId: 'conv', fromSequence: 0, nextSequence: 3, hasMore: false,
    events: [
      { eventId: 'evt_1', conversationId: 'conv', sequence: 1, time: 't', type: 'turn.started', payload: { turnId: 't1' } },
      encryptedEvent(granted, 2, { turnId: 't1', role: 'assistant' }, { delta: { text: 'hello' } }),
      encryptedEvent(foreign, 3, { turnId: 't1', role: 'assistant' }, { delta: { text: 'secret' } }),
    ],
  };
  const opened = await api().decryptPage('b1', 'conv', page, 'summary');
  expect(opened.events.map((event) => event.sequence)).toEqual([1, 2, 3]);
  expect(opened.events[1].payload).toEqual({ turnId: 't1', role: 'assistant', delta: { text: 'hello' } });
  expect(opened.events[2].payload).toEqual({ turnId: 't1', role: 'assistant', detailLocked: true });
  // A reconnect does not register a second time.
  await act(async () => { await api().refresh(); });
  expect(backend.sendCommand.mock.calls.filter(([frame]) => frame.type === 'history.recipient.register')).toHaveLength(1);
});

it('keeps live events in arrival order while a wrap is being fetched', async () => {
  const backend = fakeBackend();
  const api = await mount(backend);
  const key = backend.key();
  backend.hold();
  const delivered: unknown[] = [];
  const deliver = (event: Record<string, unknown>) => delivered.push(event.sequence);
  const onError = vi.fn();
  api().receiveSocketEvent('b1', 'conv', encryptedEvent(key, 5, { turnId: 't' }, { delta: { text: 'a' } }), undefined, 'full', deliver, onError);
  api().receiveSocketEvent('b1', 'conv', { conversationId: 'conv', sequence: 6, payload: { turnId: 't' } }, undefined, 'full', deliver, onError);
  expect(delivered).toEqual([]);
  // Another conversation is not held up.
  api().receiveSocketEvent('b1', 'other', { conversationId: 'other', sequence: 1, payload: {} }, undefined, 'full', deliver, onError);
  expect(delivered).toEqual([1]);
  await act(async () => { backend.releaseAll(); await vi.waitFor(() => expect(delivered).toEqual([1, 5, 6])); });
  // With the key warm, later encrypted frames deliver synchronously.
  api().receiveSocketEvent('b1', 'conv', encryptedEvent(key, 7, {}, { text: 'b' }), undefined, 'full', deliver, onError);
  expect(delivered).toEqual([1, 5, 6, 7]);
  expect(onError).not.toHaveBeenCalled();
});

it('counts live events waiting for decryption and drops them with their socket', async () => {
  const backend = fakeBackend();
  const api = await mount(backend);
  const key = backend.key();
  backend.hold();
  const delivered: unknown[] = [];
  const deliver = (event: Record<string, unknown>) => delivered.push(event.sequence);
  api().receiveSocketEvent('b1', 'conv', encryptedEvent(key, 5, {}, { text: 'a' }), undefined, 'full', deliver, vi.fn(), 300);
  api().receiveSocketEvent('b1', 'conv', { conversationId: 'conv', sequence: 6, payload: {} }, undefined, 'full', deliver, vi.fn(), 40);
  expect(api().liveDecryptBacklog('b1')).toEqual({ events: 2, chars: 340 });
  expect(api().liveDecryptBacklog('b2')).toEqual({ events: 0, chars: 0 });

  // The socket closed: the held events are abandoned (resubscribing replays them).
  api().dropLiveDecryption('b1');
  expect(api().liveDecryptBacklog('b1')).toEqual({ events: 0, chars: 0 });
  // A new event does not wait behind the abandoned chain.
  api().receiveSocketEvent('b1', 'conv', { conversationId: 'conv', sequence: 7, payload: {} }, undefined, 'full', deliver, vi.fn(), 10);
  expect(delivered).toEqual([7]);
  await act(async () => { backend.releaseAll(); await new Promise((resolve) => setTimeout(resolve, 20)); });
  expect(delivered).toEqual([7]);
});

it('decrypts encrypted manifest titles once the backend is ready', async () => {
  const backend = fakeBackend();
  const api = await mount(backend);
  const key = backend.key();
  const manifest = { id: 'conv', title: '', titleEnc: { kid: b64(key.kid), ct: b64(sealHistoryContent(key, 'conv', HistoryContentStream.EventFull, 0, new TextEncoder().encode('加密标题'))) } } as ConversationManifest;
  expect(api().withDecryptedTitles('b1', [manifest])[0].title).toBe('');
  await act(async () => { await api().decryptManifestTitles('b1', [manifest]); });
  expect(api().withDecryptedTitles('b1', [manifest])[0].title).toBe('加密标题');
  expect(api().titleRevision).toBe(1);
});

it('locked rows stay visible in the chat without joining a process group', () => {
  const base = { raw: '', at: 0, conversationId: 'c', turnId: 't1' };
  const entries: TimelineEntry[] = [
    { ...base, id: 'u', kind: 'outgoing', title: 'You', subtitle: 'hi' },
    { ...base, id: 'tool', kind: 'system', title: '工具调用', subtitle: '', category: 'tool', phase: 'completed' },
    { ...base, id: 'v2-locked-c-t1', kind: 'system', title: '历史已加密', subtitle: '此设备尚未获授权查看这段历史', detailLocked: true },
  ];
  const visible = entries.filter(isChatTimelineEntry);
  expect(visible.map((entry) => entry.id)).toContain('v2-locked-c-t1');
  const items = buildChatRenderItems(visible);
  expect(items.some((item) => item.type === 'entry' && item.entry.id === 'v2-locked-c-t1')).toBe(true);
  expect(items.some((item) => item.type === 'executionGroup' && item.entries.some((entry) => entry.detailLocked))).toBe(false);
});

it('renders the recovery QR code so jsQR reads the payload back', () => {
  const payload = recoveryQrPayload(new Uint8Array(32).fill(7));
  const qr = encodeQrCode(payload);
  const scale = 4;
  const quiet = 4;
  const dim = (qr.size + quiet * 2) * scale;
  const pixels = new Uint8ClampedArray(dim * dim * 4).fill(255);
  qr.modules.forEach((row, y) => row.forEach((dark, x) => {
    if (!dark) return;
    for (let dy = 0; dy < scale; dy++) for (let dx = 0; dx < scale; dx++) {
      const index = (((y + quiet) * scale + dy) * dim + (x + quiet) * scale + dx) * 4;
      pixels[index] = pixels[index + 1] = pixels[index + 2] = 0;
    }
  }));
  expect(jsQR(pixels, dim, dim)?.data).toBe(payload);
});

it('a backend without history encryption is never asked', async () => {
  const backend = fakeBackend();
  await mount(backend, { supported: false, status: 'unavailable' });
  expect(backend.sendCommand).not.toHaveBeenCalled();
  expect(seeds.has('b1')).toBe(false);
});

it('replaces a revoked device key with a fresh one when registration conflicts', async () => {
  const backend = fakeBackend();
  const revoked = new Uint8Array(32).fill(9);
  seeds.set('b1', Uint8Array.from(revoked));
  backend.revokedKeys.add(encodeBase64Url(historyRecipientKeyPairFromSeed(revoked).publicKey));
  const api = await mount(backend);
  expect(seeds.get('b1')).not.toEqual(revoked);
  expect(api().view.localRid).toBe(backend.state.myRid);
  expect(api().view.keyError).toBeUndefined();
  expect(backend.sendCommand.mock.calls.filter(([frame]) => frame.type === 'history.recipient.register')).toHaveLength(2);
});

const commandTypes = (backend: ReturnType<typeof fakeBackend>) => backend.sendCommand.mock.calls.map(([frame]) => frame.type);

it('a pushed grant update unlocks the listed conversations without polling', async () => {
  const backend = fakeBackend();
  backend.state.mode = 'e2e';
  const onUnlocked = vi.fn();
  const api = await mount(backend, { onUnlocked });
  const rid = backend.state.myRid!;
  backend.state.grants = [{ grantId: 'grt_1', rid, deviceId: 'dev_self', requestedAt: 't', status: 'pending' }];
  await act(async () => { await api().refresh(); });
  const key = backend.key(false);
  const page = () => ({ conversationId: 'conv', events: [encryptedEvent(key, 1, { turnId: 't1' }, { delta: { text: 'old' } })] });
  expect((await api().decryptPage('b1', 'conv', page(), 'full')).events[0].payload).toEqual({ turnId: 't1', detailLocked: true });

  // Waiting for the grant does not poll the state.
  vi.useFakeTimers();
  const reads = commandTypes(backend).filter((type) => type === 'history.encryption.get').length;
  await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
  expect(commandTypes(backend).filter((type) => type === 'history.encryption.get').length).toBe(reads);

  // Another device re-wraps a batch: the update names the conversations.
  backend.grant(key);
  await act(async () => {
    api().receiveUpdate('b1', { epoch: 2, mode: 'e2e', reason: 'grant.progress', rid, grantId: 'grt_1', conversationIds: ['conv'] });
    api().receiveUpdate('b1', { epoch: 2, mode: 'e2e', reason: 'grant.progress', rid, grantId: 'grt_1', conversationIds: ['conv2'] });
    // Updates for another recipient or backend unlock nothing.
    api().receiveUpdate('b1', { epoch: 2, mode: 'e2e', reason: 'grant.progress', rid: 'someone_else', conversationIds: ['x'] });
    api().receiveUpdate('b2', { epoch: 2, mode: 'e2e', reason: 'grant.fulfilled', rid });
    await vi.advanceTimersByTimeAsync(300);
  });
  vi.useRealTimers();
  // Bursts fold into one unlock and one state read.
  expect(onUnlocked).toHaveBeenCalledTimes(1);
  expect(onUnlocked).toHaveBeenCalledWith(['conv', 'conv2']);
  await act(async () => { await vi.waitFor(() => expect(commandTypes(backend).filter((type) => type === 'history.encryption.get').length).toBe(reads + 1)); });
  // The negative cache was dropped: the same page opens now.
  expect((await api().decryptPage('b1', 'conv', page(), 'full')).events[0].payload).toEqual({ turnId: 't1', delta: { text: 'old' } });

  // The final update unlocks everything still locked, once.
  backend.state.grants = [{ grantId: 'grt_1', rid, deviceId: 'dev_self', requestedAt: 't', status: 'fulfilled' }];
  await act(async () => {
    api().receiveUpdate('b1', { epoch: 3, mode: 'e2e', reason: 'grant.fulfilled', rid, grantId: 'grt_1' });
    await vi.waitFor(() => expect(onUnlocked).toHaveBeenCalledTimes(2));
  });
  expect(onUnlocked).toHaveBeenLastCalledWith(undefined);
  await act(async () => { await vi.waitFor(() => expect(api().view.state?.grants[0].status).toBe('fulfilled')); });
  expect(onUnlocked).toHaveBeenCalledTimes(2);
});

it('a revoked device never registers or re-keys, locks its rows and registers afresh once restored', async () => {
  const backend = fakeBackend();
  const old = new Uint8Array(32).fill(5);
  seeds.set('b1', Uint8Array.from(old));
  backend.revokedKeys.add(encodeBase64Url(historyRecipientKeyPairFromSeed(old).publicKey));
  backend.state.mode = 'e2e';
  backend.state.myAccess = 'revoked';
  backend.state.revokedDevices = [{ deviceId: 'dev_self', revokedAt: 't' }];
  backend.block(true);
  const api = await mount(backend);
  expect(api().revoked).toBe(true);
  expect(api().view.keyError).toBeUndefined();
  expect(commandTypes(backend)).toEqual(['history.encryption.get']);
  expect(seeds.get('b1')).toEqual(old);
  // Encrypted rows project locked; no wraps are asked for.
  const key = backend.key();
  const opened = await api().decryptPage('b1', 'conv', { events: [encryptedEvent(key, 1, {}, { text: 'x' })] }, 'full');
  expect(opened.events[0].payload).toEqual({ detailLocked: true });
  expect(backend.wrapsFetched).toEqual([]);
  // Other devices' updates re-read the state but never register.
  await act(async () => {
    api().receiveUpdate('b1', { epoch: 2, mode: 'e2e', reason: 'grant.requested' });
    await vi.waitFor(() => expect(commandTypes(backend)).toEqual(['history.encryption.get', 'history.encryption.get']));
  });
  expect(api().revoked).toBe(true);

  // Another device restores this one: it registers a fresh key.
  backend.block(false);
  backend.state.myAccess = 'unregistered';
  backend.state.revokedDevices = [];
  await act(async () => {
    api().receiveUpdate('b1', { epoch: 3, mode: 'e2e', reason: 'device.restored', deviceId: 'dev_self' });
    // The kept key was revoked (CONFLICT): a fresh one is registered.
    await vi.waitFor(() => expect(commandTypes(backend).slice(3)).toEqual(['history.recipient.register', 'history.recipient.register', 'history.encryption.get']));
  });
  expect(api().view.localRid).toBe(backend.state.myRid);
  expect(api().revoked).toBe(false);
  expect(seeds.get('b1')).not.toEqual(old);
});

it('a command refused as revoked stops registration without a re-key loop', async () => {
  const backend = fakeBackend();
  backend.block(true);
  const api = await mount(backend);
  // The state did not say so yet; the refused registration does.
  expect(api().revoked).toBe(true);
  expect(api().view.keyError).toBeUndefined();
  expect(commandTypes(backend)).toEqual(['history.encryption.get', 'history.recipient.register']);
  backend.state.myAccess = 'revoked';
  await act(async () => { await api().refresh(); });
  expect(commandTypes(backend).filter((type) => type === 'history.recipient.register')).toHaveLength(1);
  expect(api().revoked).toBe(true);
});

it('HISTORY_KEY_REQUIRED registers this device again; a missing recovery key shows a dismissible notice per backend', async () => {
  localStorage.removeItem('todex.history.recoveryNoticeDismissed.v1');
  const backend = fakeBackend();
  const api = await mount(backend);
  expect(api().recoveryMissing).toBe(true);
  expect(api().recoveryNoticeVisible).toBe(true);
  await act(async () => { api().dismissRecoveryNotice(); });
  expect(api().recoveryNoticeVisible).toBe(false);
  expect(api().recoveryMissing).toBe(true);
  expect(JSON.parse(localStorage.getItem('todex.history.recoveryNoticeDismissed.v1') ?? '[]')).toEqual(['b1']);

  // The backend lost this device as a recipient: a write fails with
  // HISTORY_KEY_REQUIRED and the client registers once more.
  backend.state.myRid = undefined;
  backend.sendCommand.mockClear();
  await act(async () => { await Promise.all([api().keyRequired(), api().keyRequired()]); });
  expect(backend.sendCommand.mock.calls.map(([frame]) => frame.type)).toEqual(['history.encryption.get', 'history.recipient.register', 'history.encryption.get']);
  expect(api().view.localRid).toBe(backend.state.myRid);
  localStorage.removeItem('todex.history.recoveryNoticeDismissed.v1');
});

it('explains the forced e2e write errors', () => {
  expect(historyErrorMessage('HISTORY_READ_ONLY')).toBe('这是旧版未加密历史，只读。');
  expect(historyErrorMessage('HISTORY_KEY_REQUIRED')).toContain('本设备尚未登记历史密钥');
  expect(historyErrorMessage('CONFLICT')).toBeNull();
});

it('retrying a recovery key after a failed save uploads the same key the shown words belong to', async () => {
  const backend = fakeBackend();
  const api = await mount(backend);
  const draft = api().createRecoveryDraft();
  backend.recoveryReplies.push('timeout');
  await expect(api().confirmRecoveryKey(draft)).rejects.toThrow('timed out');
  await act(async () => { await api().confirmRecoveryKey(draft); });
  const uploaded = backend.sendCommand.mock.calls.filter(([frame]) => frame.type === 'history.recovery.set').map(([frame]) => frame.payload.publicKey);
  const expected = b64(historyRecipientKeyPairFromSeed(recoverySeedFromWords(draft.words)).publicKey);
  expect(uploaded).toEqual([expected, expected]);
  expect(draft.rid).toBe(b64(historyRecipientId(decodeBase64UrlBytes(expected))));
});

it('a recovery key the backend registers under another rid is reported as not saved', async () => {
  const backend = fakeBackend();
  const api = await mount(backend);
  backend.recoveryReplies.push('wrong-rid');
  await expect(api().confirmRecoveryKey(api().createRecoveryDraft())).rejects.toThrow('不一致');
});

const peerKey = historyRecipientKeyPairFromSeed(new Uint8Array(32).fill(5)).publicKey;
const impostorKey = historyRecipientKeyPairFromSeed(new Uint8Array(32).fill(6)).publicKey;
const peerGrant = (publicKey: Uint8Array) => ({ grantId: 'grt_peer', rid: b64(historyRecipientId(publicKey)), deviceId: 'dev_peer', requestedAt: 'now', status: 'pending', publicKey: b64(publicKey) });
const keysListed = (backend: ReturnType<typeof fakeBackend>) => backend.sendCommand.mock.calls.filter(([frame]) => frame.type === 'history.keys.list').length;
const settle = () => act(async () => { await new Promise((resolve) => setTimeout(resolve, 50)); });

it('a group grant whose key is not the one the roster lists waits for a manual decision', async () => {
  const backend = fakeBackend();
  backend.state.grants = [peerGrant(impostorKey)];
  await mount(backend, { autoGrantRecipients: () => new Map([['dev_peer', b64(peerKey)]]) });
  await settle();
  expect(keysListed(backend)).toBe(0);
});

it('a self-consistent key and rid the roster does not list is not auto-granted either', async () => {
  const backend = fakeBackend();
  backend.state.grants = [peerGrant(peerKey)];
  await mount(backend, { autoGrantRecipients: () => new Map([['dev_peer', b64(impostorKey)]]) });
  await settle();
  expect(keysListed(backend)).toBe(0);
});

it('a group grant for the roster key is fulfilled without asking', async () => {
  const backend = fakeBackend();
  backend.state.grants = [peerGrant(peerKey)];
  await mount(backend, { autoGrantRecipients: () => new Map([['dev_peer', b64(peerKey)]]) });
  await act(async () => { await vi.waitFor(() => expect(keysListed(backend)).toBe(1)); });
  const fulfil = backend.sendCommand.mock.calls.find(([frame]) => frame.type === 'history.grant.fulfill');
  expect(fulfil?.[0].payload).toMatchObject({ rid: b64(historyRecipientId(peerKey)), grantId: 'grt_peer', complete: true });
});

it('batches encrypted manifest title wraps via history.keys.wrapsBatch when supported', async () => {
  const backend = fakeBackend();
  const api = await mount(backend, { wrapsBatch: true });
  const k1 = backend.key();
  const k2 = backend.key();
  const k3 = backend.key();
  const sealedTitle = (convId: string, key: HistorySegmentKey, title: string) => {
    const sealed = sealHistoryContent(key, convId, HistoryContentStream.EventFull, 0, new TextEncoder().encode(title));
    return {
      schemaVersion: 2, id: convId, provider: 'codex', ownerId: 'o', workspace: '/w', status: 'idle',
      createdAt: 'now', updatedAt: 'now', title: '',
      titleEnc: { v: 1, kid: b64(key.kid), ct: b64(sealed) },
    } as ConversationManifest;
  };
  const manifests = [
    sealedTitle('c1', k1, 'First secret'),
    sealedTitle('c2', k2, 'Second secret'),
    sealedTitle('c3', k3, 'Third secret'),
  ];
  backend.sendCommand.mockClear();
  await act(async () => { await api().decryptManifestTitles('b1', manifests); });
  const types = backend.sendCommand.mock.calls.map(([frame]) => frame.type);
  expect(types).toEqual(['history.keys.wrapsBatch']);
  expect(api().withDecryptedTitles('b1', manifests).map((m) => m.title)).toEqual([
    'First secret',
    'Second secret',
    'Third secret',
  ]);
});
