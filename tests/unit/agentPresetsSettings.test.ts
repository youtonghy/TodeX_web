import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { ConnectionError } from '@todex/protocol/connectionError';
import type { AgentCallingSettings, AgentPreset, V2ApiClient } from '@todex/protocol/v2';
import { AgentPresetsSection } from '../../src/renderer/components/agentPresets/AgentPresetsSettings';

vi.hoisted(() => {
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, media: '', onchange: null });
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.CSS ??= { escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, character => `\\${character}`) } as typeof CSS;
});
let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React });
  // The preset avatars draw on a canvas and pause off screen; jsdom has
  // neither, and an avatar without a 2D context simply draws nothing.
  Object.assign(globalThis, {
    IntersectionObserver: class { observe() {} unobserve() {} disconnect() {} },
  });
  HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext;
});
afterEach(() => { act(() => root?.unmount()); container?.remove(); vi.restoreAllMocks(); });

const models = [
  { id: 'opus', displayName: 'Opus', description: '', isDefault: true, supportedReasoningEfforts: ['low', 'medium', 'high'] },
];
const providers = [
  { id: 'claude-code', displayName: 'Claude Code', available: true, profiles: [], models, capabilities: {} },
  { id: 'codex', displayName: 'Codex CLI', available: true, profiles: [], models: [], capabilities: {} },
  { id: 'opencode', displayName: 'OpenCode', available: false, profiles: [], models: [], capabilities: {} },
];
const preset = (fields: Partial<AgentPreset>): AgentPreset => ({
  id: 'p', name: 'p', description: '', systemPrompt: 'prompt', agent: null, model: null, reasoningEffort: null, revision: 1, updatedAt: 0, ...fields,
});
const presets = [
  preset({ id: 'p1', name: '设计师', description: '界面设计', agent: 'claude-code', model: 'opus', reasoningEffort: 'high' }),
  preset({ id: 'p2', name: '代码审查' }),
  preset({ id: 'p3', name: '旧工具', agent: 'opencode' }),
  preset({ id: 'p4', name: '仅 Codex', agent: 'codex' }),
];
const calling = (enabled: boolean): AgentCallingSettings => ({
  scope: { agents: ['claude-code', 'opencode'], models: {} },
  mcp: { enabled, approval: 'ask', injected: enabled },
  apiListener: { enabled: false, host: '127.0.0.1', port: 7346, listening: false, baseUrl: null, pendingRestart: false },
  limits: { maxConcurrentCalls: 4, maxWaitSecs: 1200, defaultWaitSecs: 300 },
});

function fakeApi(overrides: Partial<Record<keyof V2ApiClient, unknown>> = {}) {
  return {
    listAgentPresets: vi.fn(async () => ({ presets })),
    getAgentCalling: vi.fn(async () => calling(true)),
    listProviderModels: vi.fn(async () => ({ provider: 'claude-code', models })),
    createAgentPreset: vi.fn(),
    updateAgentPreset: vi.fn(),
    deleteAgentPreset: vi.fn(async () => {}),
    ...overrides,
  } as unknown as V2ApiClient;
}

async function render(api: V2ApiClient, onOpenAgentCalling = vi.fn()) {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => {
    root.render(createElement(AgentPresetsSection, { api, providers: providers as never, workspace: '/w', modelCatalog: [], onOpenAgentCalling }));
  });
  return onOpenAgentCalling;
}

const rowOf = (name: string) => [...container.querySelectorAll<HTMLElement>('[role="row"]')].find(row => row.textContent?.includes(name))!;

it('lists presets with their locked agent, model and effort, and what is left to the caller', async () => {
  await render(fakeApi());
  const designer = rowOf('设计师');
  expect(designer.textContent).toContain('界面设计');
  expect(designer.textContent).toContain('Claude Code');
  expect(designer.textContent).toContain('Opus');
  const reviewer = rowOf('代码审查');
  expect(reviewer.textContent).toContain('由调用方决定');
  expect(container.textContent).not.toContain('需先开启 Agent 调用');
});

it('warns when a locked agent is unavailable or outside the Agent Calling scope', async () => {
  await render(fakeApi());
  expect(rowOf('旧工具').textContent).toContain('锁定的 Agent 当前不可用');
  expect(rowOf('仅 Codex').textContent).toContain('锁定的 Agent 不在 Agent 调用范围内');
  expect(rowOf('设计师').textContent).not.toContain('锁定的');
});

it('asks to turn on Agent Calling first and links to its page', async () => {
  const open = await render(fakeApi({ getAgentCalling: vi.fn(async () => calling(false)) }));
  expect(container.textContent).toContain('需先开启 Agent 调用');
  const button = [...container.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === '前往 Agent 调用')!;
  await act(async () => { button.click(); });
  expect(open).toHaveBeenCalledOnce();
});

it('shows the empty state, and a note on a backend that predates presets', async () => {
  await render(fakeApi({ listAgentPresets: vi.fn(async () => ({ presets: [] })) }));
  expect(container.textContent).toContain('还没有 Agent 预设');
  act(() => root.unmount()); container.remove();
  await render(fakeApi({ listAgentPresets: vi.fn(async () => { throw ConnectionError.apiRequestFailed(404, 'NOT_FOUND', 'not found'); }) }));
  expect(container.textContent).toContain('此后端暂不支持 Agent 预设');
  expect(container.querySelector('[role="grid"]')).toBeNull();
});

it('deletes a preset after the confirmation', async () => {
  const api = fakeApi();
  await render(api);
  const remove = rowOf('代码审查').querySelector<HTMLButtonElement>('button[aria-label="删除 代码审查"]')!;
  await act(async () => { remove.click(); });
  const confirm = [...document.querySelectorAll<HTMLButtonElement>('[role="dialog"] button')].find(item => item.textContent === '删除')!;
  await act(async () => { confirm.click(); });
  expect(api.deleteAgentPreset).toHaveBeenCalledWith('p2');
  expect(container.textContent).not.toContain('代码审查');
});
