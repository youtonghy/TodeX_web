import { describe, expect, it } from 'vitest';
import type { AgentCallSession } from '@todex/protocol/agentCalling';
import type { ConversationManifest } from '@todex/protocol/v2';
import { agentCallChildrenByParent, sidebarAgentCalls } from '../../src/renderer/session/sidebarAgentCalls';

function child(id: string, status: string, updatedAt: string, preset?: string): ConversationManifest {
  return {
    schemaVersion: 1, id, provider: 'codex', ownerId: 'local', workspace: '/w', status, lastSequence: 1,
    createdAt: updatedAt, updatedAt, parentConversationId: 'parent',
    ...(preset ? { agentPreset: { id: `p-${preset}`, name: preset } } : {}),
  } as ConversationManifest;
}

function live(id: string, status: AgentCallSession['status'], extra: Partial<AgentCallSession> = {}): AgentCallSession {
  return { childConversationId: id, agent: 'claude-code', status, turns: [], updatedSequence: 1, ...extra };
}

describe('sidebarAgentCalls', () => {
  it('shows only working agents under a conversation that is not open', () => {
    const children = [child('a', 'idle', '2026-01-01T00:00:00Z'), child('b', 'running', '2026-01-01T00:01:00Z', 'Designer'), child('c', 'waitingPermission', '2026-01-01T00:02:00Z')];
    const { items, hidden } = sidebarAgentCalls({ children, selected: false });
    expect(items.map((item) => [item.childConversationId, item.status])).toEqual([['c', 'waiting_permission'], ['b', 'running']]);
    expect(items[1]).toMatchObject({ presetName: 'Designer', presetId: 'p-Designer', agent: 'codex', active: true });
    expect(hidden).toBe(0);
  });

  it('keeps finished agents under the open conversation, working ones first, and folds the rest', () => {
    const children = ['a', 'b', 'c', 'd'].map((id, index) => child(id, id === 'b' ? 'running' : id === 'c' ? 'failed' : 'idle', `2026-01-01T00:0${index}:00Z`));
    const { items, hidden } = sidebarAgentCalls({ children, selected: true });
    expect(items.map((item) => [item.childConversationId, item.status])).toEqual([['b', 'running'], ['d', 'completed'], ['c', 'failed']]);
    expect(hidden).toBe(1);
  });

  it("prefers the parent's own record of a call over the listed child", () => {
    const { items } = sidebarAgentCalls({
      children: [child('a', 'running', '2026-01-01T00:00:00Z', 'Designer')],
      live: [live('a', 'cancelled', { agent: '' }), live('b', 'running', { presetName: 'Reviewer' })],
      selected: true,
    });
    expect(items).toEqual([
      { childConversationId: 'b', agent: 'claude-code', presetName: 'Reviewer', status: 'running', active: true },
      { childConversationId: 'a', agent: 'codex', presetId: 'p-Designer', presetName: 'Designer', status: 'cancelled', active: false },
    ]);
  });

  it('groups children by parent and leaves listed conversations out', () => {
    const listed = { ...child('x', 'idle', '2026-01-01T00:00:00Z'), parentConversationId: undefined } as ConversationManifest;
    const grouped = agentCallChildrenByParent([listed, child('a', 'idle', '2026-01-01T00:00:00Z')]);
    expect([...grouped.keys()]).toEqual(['parent']);
  });
});
