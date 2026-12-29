import { describe, expect, it } from 'vitest';
import {
  conversationAttention,
  usesSharedReadPosition,
  watchedReadConversationIds,
} from '../../src/renderer/session/conversationAttention';

const idle = { nativeStatus: 'idle', updatedAt: 100, lastCompletedAt: 100, lastReadAt: 50 };
const failed = { ...idle, nativeStatus: 'failed' };
const reply = { at: 100, kind: 'incoming' as const, title: 'done' };

describe('conversationAttention and read visibility', () => {
  it('uses local lastReadAt without shared read positions', () => {
    expect(conversationAttention(idle, reply, 100)).toBe('unread');
    expect(conversationAttention({ ...idle, lastReadAt: 200 }, reply, 100)).toBeNull();
    expect(conversationAttention(failed, undefined, undefined)).toBe('issue');
  });

  it('uses shared read positions when available and excludes private conversations', () => {
    expect(conversationAttention(idle, reply, 100, false)).toBeNull();
    expect(conversationAttention({ ...idle, lastReadAt: 500 }, reply, 100, true)).toBe('unread');
    const readSync = { b1: true };
    expect(usesSharedReadPosition({ backendConnectionId: 'b1' }, readSync)).toBe(true);
    expect(usesSharedReadPosition({ backendConnectionId: 'b2', readSequence: 4 }, readSync)).toBe(true);
    expect(usesSharedReadPosition({ backendConnectionId: 'b2' }, readSync)).toBe(false);
    expect(usesSharedReadPosition({ backendConnectionId: 'b1', ephemeral: true }, readSync)).toBe(false);
    expect(usesSharedReadPosition({ backendConnectionId: 'b1', ephemeral: true, readSequence: 2 }, readSync)).toBe(false);
  });

  it('omits activeConversationId while the main chat view is hidden', () => {
    expect(watchedReadConversationIds('c1', false, [])).toEqual([]);
    expect(watchedReadConversationIds('c1', false, ['c2'])).toEqual(['c2']);
    expect(watchedReadConversationIds('c1', true, [])).toEqual(['c1']);
    expect(watchedReadConversationIds('c1', true, ['c1', 'c2'])).toEqual(['c1', 'c2']);
  });
});
