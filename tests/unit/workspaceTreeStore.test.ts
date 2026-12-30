import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BigWorkspace } from '@todex/protocol/workspaceTree';
import {
  applyRemoteWorkspaceTree,
  getStoredWorkspaceTree,
  reloadWorkspaceTreeStoreForTests,
  removeWorkspacesFromStoredTree,
  setStoredBigWorkspaces,
  subscribeWorkspaceTreeChanges,
} from '../../src/renderer/session/workspaceTreeStore';

const TREE_KEY = 'todex.sidebar.workspaceTree.v1';
const TREE_META_KEY = 'todex.sidebar.workspaceTree.meta.v1';

function sampleTree(name: string, items: BigWorkspace['items'] = []): BigWorkspace[] {
  return [{ id: 'bigws_default', name, items }];
}

describe('workspaceTreeStore sync persistence', () => {
  beforeEach(() => {
    window.localStorage.clear();
    reloadWorkspaceTreeStoreForTests();
  });

  it('reads legacy bare-array localStorage with updatedAt 0', () => {
    const legacy = sampleTree('Legacy', [{ id: 'wn_ws_a', kind: 'workspace', name: 'App', workspaceId: 'ws_a' }]);
    window.localStorage.setItem(TREE_KEY, JSON.stringify(legacy));
    reloadWorkspaceTreeStoreForTests();

    expect(getStoredWorkspaceTree()).toEqual({ bigWorkspaces: legacy, updatedAt: 0 });
  });

  it('persists bare array + meta on local edit and notifies local change listeners', () => {
    const listener = vi.fn();
    const unsub = subscribeWorkspaceTreeChanges(listener);
    try {
      const next = sampleTree('Local');
      setStoredBigWorkspaces(next);
      const first = getStoredWorkspaceTree();
      expect(first).not.toBeNull();
      expect(first!.updatedAt).toBeGreaterThan(0);
      // Rollback safety: TREE_KEY remains a bare BigWorkspace[] array.
      expect(JSON.parse(window.localStorage.getItem(TREE_KEY)!)).toEqual(next);
      expect(JSON.parse(window.localStorage.getItem(TREE_META_KEY)!)).toEqual({ updatedAt: first!.updatedAt });
      expect(listener).toHaveBeenCalledTimes(1);

      setStoredBigWorkspaces(sampleTree('Local 2'));
      const second = getStoredWorkspaceTree();
      expect(second!.updatedAt).toBeGreaterThan(first!.updatedAt);
      expect(listener).toHaveBeenCalledTimes(2);
    } finally {
      unsub();
    }
  });

  it('applies newer remote snapshots without triggering local push and ignores stale ones', () => {
    const listener = vi.fn();
    const unsub = subscribeWorkspaceTreeChanges(listener);
    try {
      const remoteNew = { bigWorkspaces: sampleTree('Remote New'), updatedAt: 5000 };
      expect(applyRemoteWorkspaceTree(remoteNew)).toBe(true);
      expect(getStoredWorkspaceTree()).toEqual(remoteNew);
      expect(listener).not.toHaveBeenCalled();

      // Identical snapshot is a no-op.
      expect(applyRemoteWorkspaceTree(remoteNew)).toBe(false);

      // Older snapshot is ignored.
      expect(applyRemoteWorkspaceTree({ bigWorkspaces: sampleTree('Remote Old'), updatedAt: 4999 })).toBe(false);
      expect(getStoredWorkspaceTree()).toEqual(remoteNew);
      expect(listener).not.toHaveBeenCalled();
    } finally {
      unsub();
    }
  });

  it('removes deleted workspaces while demoting occupied workspace folders and honors notifyLocalChange', () => {
    setStoredBigWorkspaces(sampleTree('Root', [
      {
        id: 'wn_parent',
        kind: 'folder',
        name: 'Parent',
        workspaceId: 'ws_parent',
        children: [{ id: 'wn_child', kind: 'workspace', name: 'Child', workspaceId: 'ws_child' }],
      },
      { id: 'wn_other', kind: 'workspace', name: 'Other', workspaceId: 'ws_other' },
    ]));

    const listener = vi.fn();
    const unsub = subscribeWorkspaceTreeChanges(listener);
    try {
      expect(removeWorkspacesFromStoredTree(['ws_parent'], { notifyLocalChange: false })).toBe(true);
      expect(listener).not.toHaveBeenCalled();
      expect(getStoredWorkspaceTree()!.bigWorkspaces[0].items).toEqual([
        {
          id: 'wn_parent',
          kind: 'folder',
          name: 'Parent',
          children: [{ id: 'wn_child', kind: 'workspace', name: 'Child', workspaceId: 'ws_child' }],
        },
        { id: 'wn_other', kind: 'workspace', name: 'Other', workspaceId: 'ws_other' },
      ]);

      expect(removeWorkspacesFromStoredTree(['ws_other'])).toBe(true);
      expect(listener).toHaveBeenCalledTimes(1);
      expect(getStoredWorkspaceTree()!.bigWorkspaces[0].items).toHaveLength(1);
    } finally {
      unsub();
    }
  });
});
