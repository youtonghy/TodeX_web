import { describe, expect, it, vi } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import type { ConversationManifest } from '@todex/protocol/v2';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
import {
  createConversationStores,
  useTimelineSelector,
  visibleConversationTimeline,
} from '../../src/renderer/session/conversationStore';
import { RequestCache } from '../../src/renderer/session/store/requestCache';
import { mergeManifestConversations, type ConversationRecord, type TimelineEntry, type WorkspaceRecord } from '../../src/renderer/session/helpers';
import { buildWorkspaceById, ownerBackendId } from '../../src/renderer/session/backendRouting';
import { groupAttachmentRefillRanges, isAttachmentPayloadUnreadable } from '../../src/renderer/session/sentAttachments';

const row = (id: string, conversationId: string, at: number): TimelineEntry => ({
  id,
  kind: 'outgoing',
  conversationId,
  title: 'You',
  subtitle: `msg ${id}`,
  at,
  sequence: at,
} as TimelineEntry);

describe('POOL-01 / POOL-02: conversationStore projection cache & conditional timeline selector', () => {
  it('POOL-01: returns raw array directly when no attachments exist and updates projection when partition changes', () => {
    const stores = createConversationStores();
    const entries = [row('m1', 'c1', 1)];
    stores.timeline.replaceConversation('c1', entries);
    expect(visibleConversationTimeline(stores, 'c1')).toBe(stores.timeline.forConversation('c1'));

    stores.sentAttachments.set([{
      conversationId: 'c1',
      requestId: 'r1',
      eventId: 'm1',
      text: 'updated',
      attachments: [],
    }]);
    const projected = visibleConversationTimeline(stores, 'c1');
    expect(projected[0].subtitle).toBe('updated');
    // Same raw partition + same attachment records hits WeakMap cache.
    expect(visibleConversationTimeline(stores, 'c1')).toBe(projected);

    // Evicting the conversation drops its partition cleanly without stale cache hits.
    stores.timeline.removeConversations(new Set(['c1']));
    expect(visibleConversationTimeline(stores, 'c1')).toEqual([]);
  });

  it('POOL-02: useTimelineSelector skips subscribing and calling timeline.get() when enabled is false', async () => {
    const stores = createConversationStores();
    stores.timeline.replaceConversation('c1', [row('m1', 'c1', 1)]);
    const getSpy = vi.spyOn(stores.timeline, 'get');
    const NO_ROWS: TimelineEntry[] = [];

    let latest: TimelineEntry[] = NO_ROWS;
    function Harness({ enabled }: { enabled: boolean }) {
      latest = useTimelineSelector(
        stores,
        (timeline) => (enabled ? timeline : NO_ROWS),
        Object.is,
        enabled,
      );
      return null;
    }

    const container = document.createElement('div');
    document.body.append(container);
    const root = createRoot(container);
    try {
      await act(async () => { root.render(createElement(Harness, { enabled: false })); });
      expect(latest).toBe(NO_ROWS);
      expect(getSpy).not.toHaveBeenCalled();

      // Streaming updates while search is disabled must not trigger materializeAll().
      await act(async () => {
        stores.timeline.prependEntry(row('m2', 'c1', 2));
        stores.timeline.prependEntry(row('m3', 'c2', 3));
      });
      expect(getSpy).not.toHaveBeenCalled();

      // Enabling search subscribes and materializes the timeline.
      await act(async () => { root.render(createElement(Harness, { enabled: true })); });
      expect(getSpy).toHaveBeenCalled();
      expect(latest).toHaveLength(3);

      // Disabling again unsubscribes and stops materializing; re-enabling reflects latest updates.
      getSpy.mockClear();
      await act(async () => { root.render(createElement(Harness, { enabled: false })); });
      expect(latest).toBe(NO_ROWS);
      await act(async () => { stores.timeline.prependEntry(row('m4', 'c1', 4)); });
      expect(getSpy).not.toHaveBeenCalled();

      await act(async () => { root.render(createElement(Harness, { enabled: true })); });
      expect(getSpy).toHaveBeenCalled();
      expect(latest).toHaveLength(4);
    } finally {
      act(() => root.unmount());
      container.remove();
    }
  });
});

describe('POOL-03: duplicate workspaceId first-match semantics & v2ConversationId alias updates', () => {
  it('buildWorkspaceById preserves first-match ownership when two backends share a workspaceId', () => {
    const wsA = { id: 'shared-ws', backendConnectionId: 'backend-a' };
    const wsB = { id: 'shared-ws', backendConnectionId: 'backend-b' };
    const byId = buildWorkspaceById([wsA, wsB]);
    expect(byId.get('shared-ws')).toBe(wsA);
    expect(ownerBackendId({ workspaceId: 'shared-ws' }, byId.get('shared-ws'), 'fallback')).toBe('backend-a');
  });

  it('updates v2ConversationId alias cleanly without colliding with a newly listed manifest of the old id', () => {
    const ws = {
      id: 'w1',
      name: 'Repo',
      path: '/repo',
      tenantId: 'local',
      model: '',
      approvalPolicy: 'on-request',
      sandboxMode: 'workspace-write',
      createdAt: 1,
      updatedAt: 1,
      backendConnectionId: 'b1',
    } as WorkspaceRecord;
    const existing: ConversationRecord[] = [{
      id: 'c-new',
      workspaceId: 'w1',
      title: 'Old',
      sessionId: 'v2_c-old',
      threadId: '',
      provider: 'codex',
      v2ConversationId: 'c-old',
      backendConnectionId: 'b1',
      createdAt: 1,
      updatedAt: 1,
    } as ConversationRecord];
    const manifests: ConversationManifest[] = [
      {
        schemaVersion: 1,
        id: 'c-new',
        provider: 'codex',
        ownerId: 'o',
        workspace: '/repo',
        workspaceId: 'w1',
        title: 'Updated',
        status: 'idle',
        lastSequence: 2,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:02.000Z',
      },
      {
        schemaVersion: 1,
        id: 'c-old',
        provider: 'codex',
        ownerId: 'o',
        workspace: '/repo',
        workspaceId: 'w1',
        title: 'Separate Old',
        status: 'idle',
        lastSequence: 1,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:01.000Z',
      },
    ];
    const merged = mergeManifestConversations(existing, manifests, [ws], 'b1');
    expect(merged.map((c) => c.v2ConversationId).sort()).toEqual(['c-new', 'c-old']);
  });
});

describe('POOL-03: mergeManifestConversations O(N + M + W) correctness at scale', () => {
  it('merges 2,000 manifests cleanly while preserving reference identity on unchanged updates', () => {
    const workspaces: WorkspaceRecord[] = Array.from({ length: 20 }, (_, i) => ({
      id: `w${i}`,
      name: `Repo ${i}`,
      path: `/repo/${i}`,
      tenantId: 'local',
      model: '',
      approvalPolicy: 'on-request',
      sandboxMode: 'workspace-write',
      createdAt: 1,
      updatedAt: 1,
      backendConnectionId: 'b1',
    } as WorkspaceRecord));
    const manifests: ConversationManifest[] = Array.from({ length: 2000 }, (_, i) => ({
      schemaVersion: 1,
      id: `c${i}`,
      provider: 'codex',
      ownerId: 'o',
      workspace: `/repo/${i % 20}`,
      workspaceId: `w${i % 20}`,
      title: `Chat ${i}`,
      status: 'idle',
      lastSequence: i,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: new Date(1_700_000_000_000 + i * 1000).toISOString(),
    }));

    const first = mergeManifestConversations([], manifests, workspaces, 'b1');
    expect(first).toHaveLength(2000);
    expect(first[0].id).toBe('c1999');

    // Second merge with identical manifests returns exact same array reference.
    const second = mergeManifestConversations(first, manifests, workspaces, 'b1');
    expect(second).toBe(first);

    // Updating a single manifest only replaces that record.
    const updatedManifests = manifests.map((m, idx) => (idx === 500 ? { ...m, lastSequence: 9999 } : m));
    const third = mergeManifestConversations(first, updatedManifests, workspaces, 'b1');
    expect(third).not.toBe(first);
    expect(third.find((c) => c.id === 'c500')?.lastSequence).toBe(9999);
    expect(third.find((c) => c.id === 'c0')).toBe(first.find((c) => c.id === 'c0'));
  });
});

describe('POOL-06: RequestCache LRU order on get() while preserving TTL', () => {
  it('evicts the least recently accessed entry and still expires entries based on fetchedAt', () => {
    let now = 1000;
    const cache = new RequestCache<string>(500, 2, () => now);
    cache.set('A', 'valA');
    now += 100;
    cache.set('B', 'valB');
    now += 100;
    // Accessing A promotes A ahead of B without extending A's fetchedAt (1000).
    expect(cache.get('A')).toBe('valA');
    cache.set('C', 'valC');
    expect(cache.get('B')).toBeUndefined();
    expect(cache.get('A')).toBe('valA');
    expect(cache.get('C')).toBe('valC');

    // At t=1500 (500ms after A was set at 1000), A must expire even though it was accessed at 1200.
    now = 1500;
    expect(cache.get('A')).toBeUndefined();
    expect(cache.get('C')).toBe('valC');
  });
});

describe('CONV-04: groupAttachmentRefillRanges batches dense targets and splits sparse gaps', () => {
  it('merges dense sequences within maxGap/maxSpan and keeps sparse targets separate', () => {
    const ranges = groupAttachmentRefillRanges([
      { eventId: 'e3', sequence: 15 },
      { eventId: 'e1', sequence: 2 },
      { eventId: 'e2', sequence: 7 },
      { eventId: 'e4', sequence: 100 },
      { eventId: 'e5', sequence: 105 },
    ], 16, 6);
    expect(ranges).toEqual([
      {
        afterSequence: 1,
        limit: 6,
        targets: [
          { eventId: 'e1', sequence: 2 },
          { eventId: 'e2', sequence: 7 },
        ],
      },
      {
        afterSequence: 14,
        limit: 1,
        targets: [
          { eventId: 'e3', sequence: 15 },
        ],
      },
      {
        afterSequence: 99,
        limit: 6,
        targets: [
          { eventId: 'e4', sequence: 100 },
          { eventId: 'e5', sequence: 105 },
        ],
      },
    ]);
  });

  it('recognizes detailLocked, detailCorrupt, and raw $enc payloads as unreadable so retries stay enabled', () => {
    expect(isAttachmentPayloadUnreadable({ role: 'user', detailLocked: true })).toBe(true);
    expect(isAttachmentPayloadUnreadable({ role: 'user', detailLocked: true, detailCorrupt: true })).toBe(true);
    expect(isAttachmentPayloadUnreadable({ role: 'user', $enc: { v: 1, kid: 'k1', ct: 'abc' } })).toBe(true);
    expect(isAttachmentPayloadUnreadable({ role: 'user', text: 'hello' })).toBe(false);
    expect(isAttachmentPayloadUnreadable(null)).toBe(false);
  });
});
