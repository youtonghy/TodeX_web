import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { SmartWorkModeSettings } from '../../src/renderer/components/settings/SmartWorkModeSettings';
import { DEFAULT_SMART_WORK_MODE, normalizeSmartWorkModeConfig, type SmartWorkModeConfig } from '../../src/renderer/session/smartWorkMode';
import type { TodeXSession } from '../../src/renderer/session/useTodeXSession';

vi.hoisted(() => {
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, media: '', onchange: null });
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.CSS ??= { escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, character => `\\${character}`) } as typeof CSS;
});
let root: Root;
let container: HTMLDivElement;
beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React }); });
afterEach(() => { act(() => root?.unmount()); container?.remove(); vi.restoreAllMocks(); });

const models = [
  { id: 'claude-fable-5-2', displayName: 'Fable 5.2', description: '', isDefault: false, supportedReasoningEfforts: ['low', 'medium', 'high'] },
  { id: 'claude-opus-5-5', displayName: 'Opus 5.5', description: '', isDefault: true, supportedReasoningEfforts: ['low', 'medium', 'high'] },
];
const skill = (name: string) => ({ resourceId: `skill-${name}`, name, description: '', scope: 'user', source: 'shared-user', active: true, valid: true });
const piModels = [
  { id: 'anthropic/planner', displayName: 'Planner', description: '', isDefault: true, supportedReasoningEfforts: ['low', 'high'] },
  { id: 'anthropic/worker', displayName: 'Worker', description: '', isDefault: false, supportedReasoningEfforts: ['low', 'high'] },
];
const pi = { id: 'pi', displayName: 'Pi', available: true, profiles: [], models: piModels,
  capabilities: { permissionConfig: { modes: ['full-access'], defaultMode: 'full-access', supportsPlan: true } } };
const claude = { id: 'claude-code', displayName: 'Claude Code', available: true, profiles: [], models, capabilities: {} };

function sessionWith(overrides: Partial<Record<keyof TodeXSession, unknown>> = {}) {
  return {
    v2Providers: [claude],
    providerModels: { 'claude-code': models },
    capabilityCatalogs: { 'claude-code': { status: 'ready', skills: { provider: 'claude-code', skills: [skill('planner'), skill('reviewer')] } } },
    modelCatalog: [],
    smartWorkMode: DEFAULT_SMART_WORK_MODE,
    smartWorkModeHydrated: true,
    setSmartWorkMode: vi.fn(),
    refreshCapabilityCatalog: vi.fn(async () => {}),
    ...overrides,
  } as unknown as TodeXSession;
}

async function render(session: TodeXSession) {
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
  await act(async () => { root.render(createElement(SmartWorkModeSettings, { session })); });
}

it('shows a note instead of the controls without Claude Code on the backend', async () => {
  const session = sessionWith({ v2Providers: [{ ...claude, available: false }] });
  await render(session);
  expect(container.textContent).toContain('当前后端没有可用的 Claude Code');
  expect(container.querySelector('button[aria-label="计划阶段 · 模型"]')).toBeNull();
  expect(session.refreshCapabilityCatalog).not.toHaveBeenCalled();
});

it('shows each stage with its model and effort and execution fixed to auto-approve', async () => {
  await render(sessionWith());
  expect(container.textContent).toContain('计划阶段');
  expect(container.textContent).toContain('执行阶段');
  const planModel = container.querySelector<HTMLButtonElement>('button[aria-label="计划阶段 · 模型"]')!;
  const executeModel = container.querySelector<HTMLButtonElement>('button[aria-label="执行阶段 · 模型"]')!;
  expect(planModel.textContent).toContain('Fable 5.2');
  expect(executeModel.textContent).toContain('Opus 5.5');
  expect(container.textContent).toContain('自动审批');
});

it('falls back to the provider default for a model the list lacks', async () => {
  const config: SmartWorkModeConfig = { ...DEFAULT_SMART_WORK_MODE, plan: { model: 'retired-model', reasoningEffort: 'medium', skill: '' } };
  await render(sessionWith({ smartWorkMode: config }));
  expect(container.querySelector('button[aria-label="计划阶段 · 模型"]')!.textContent).toContain('Opus 5.5');
});

it('picks the plan skill by name from the Claude Code catalog', async () => {
  const session = sessionWith();
  await render(session);
  const trigger = [...container.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent === '无')!;
  await act(async () => { trigger.click(); });
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) => item.textContent === 'planner')!;
  await act(async () => { option.click(); });
  expect(session.setSmartWorkMode).toHaveBeenCalledWith({ ...DEFAULT_SMART_WORK_MODE, plan: { ...DEFAULT_SMART_WORK_MODE.plan, skill: 'planner' } });
});

it('keeps a configured skill the catalog no longer lists, marked as not found, and loads a missing catalog', async () => {
  const session = sessionWith({
    smartWorkMode: { ...DEFAULT_SMART_WORK_MODE, plan: { ...DEFAULT_SMART_WORK_MODE.plan, skill: 'gone' } },
    capabilityCatalogs: {},
  });
  await render(session);
  expect(container.textContent).toContain('gone（未找到）');
  expect(session.refreshCapabilityCatalog).toHaveBeenCalledWith('claude-code');
});

async function pickAgent(name: string) {
  const segment = [...container.querySelectorAll<HTMLButtonElement>('[role="radio"]')].find((item) => item.textContent === name)!;
  await act(async () => { segment.click(); });
}

it('configures Pi on its own: default models, its skills and full access', async () => {
  const session = sessionWith({
    v2Providers: [claude, pi],
    providerModels: { 'claude-code': models, pi: piModels },
    capabilityCatalogs: {
      'claude-code': { status: 'ready', skills: { provider: 'claude-code', skills: [skill('planner')] } },
      pi: { status: 'ready', skills: { provider: 'pi', skills: [skill('plan-gate')] } },
    },
  });
  await render(session);
  await pickAgent('Pi');
  expect(container.querySelector('button[aria-label="计划阶段 · 模型"]')!.textContent).toContain('Planner');
  expect(container.querySelector('button[aria-label="执行阶段 · 模型"]')!.textContent).toContain('Planner');
  expect(container.textContent).toContain('完全访问');
  expect(container.textContent).not.toContain('自动审批');
  const trigger = [...container.querySelectorAll<HTMLButtonElement>('button')].find((item) => item.textContent === '无')!;
  await act(async () => { trigger.click(); });
  const option = [...document.querySelectorAll<HTMLElement>('[role="option"]')].find((item) => item.textContent === 'plan-gate')!;
  await act(async () => { option.click(); });
  // Claude Code's stages stay as they were.
  expect(session.setSmartWorkMode).toHaveBeenCalledWith({
    ...DEFAULT_SMART_WORK_MODE,
    pi: { ...DEFAULT_SMART_WORK_MODE.pi, plan: { ...DEFAULT_SMART_WORK_MODE.pi.plan, skill: 'plan-gate' } },
  });
});

it('opens on Pi when the backend has no Claude Code', async () => {
  await render(sessionWith({ v2Providers: [pi], providerModels: { pi: piModels } }));
  expect(container.querySelector('button[aria-label="计划阶段 · 模型"]')!.textContent).toContain('Planner');
});

it('asks to update a backend whose Pi has no Plan mode', async () => {
  const old = { ...pi, capabilities: { permissionConfig: { ...pi.capabilities.permissionConfig, supportsPlan: false } } };
  await render(sessionWith({ v2Providers: [claude, old] }));
  await pickAgent('Pi');
  expect(container.textContent).toContain('更新 TodeX 后端');
  expect(container.querySelector('button[aria-label="计划阶段 · 模型"]')).toBeNull();
});

it('says so when Pi lists no models', async () => {
  await render(sessionWith({ v2Providers: [{ ...pi, models: [] }], providerModels: {} }));
  expect(container.textContent).toContain('未找到模型');
});

it('reads a configuration stored before Pi was supported, and drops malformed Pi stages', () => {
  const stored = { plan: { model: 'claude-opus-5-5', reasoningEffort: null, skill: 'planner' }, execute: { model: 'claude-fable-5-2', reasoningEffort: 'low' } };
  expect(normalizeSmartWorkModeConfig(stored)).toEqual({ ...stored, pi: DEFAULT_SMART_WORK_MODE.pi });
  expect(normalizeSmartWorkModeConfig({ ...stored, pi: { plan: 'x', execute: { model: ' anthropic/worker ', reasoningEffort: 'high' } } }).pi)
    .toEqual({ plan: { model: '', reasoningEffort: null, skill: '' }, execute: { model: 'anthropic/worker', reasoningEffort: 'high' } });
});
