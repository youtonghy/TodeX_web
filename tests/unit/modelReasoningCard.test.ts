import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ProviderModelDescriptor } from '@todex/protocol/v2';
import { ModelReasoningCard } from '../../src/renderer/components/ModelReasoningCard';
import type { TodeXSession } from '../../src/renderer/session/useTodeXSession';

vi.hoisted(() => {
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, media: '', onchange: null });
});

let root: Root;
let container: HTMLDivElement;
beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React });
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.CSS ??= { escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, character => `\\${character}`) } as typeof CSS;
  HTMLElement.prototype.scrollIntoView ??= () => {};
});
afterEach(() => {
  act(() => { root?.unmount(); });
  container?.remove();
});

const models: ProviderModelDescriptor[] = [
  { id: 'claude-opus', displayName: 'Claude Opus 5 Medium', description: '', isDefault: true, supportedReasoningEfforts: [] },
  { id: 'claude-sonnet', displayName: 'Claude Sonnet 5 High', description: '', isDefault: false, supportedReasoningEfforts: [] },
  { id: 'gpt-astra', displayName: 'GPT Astra', description: '', isDefault: false, supportedReasoningEfforts: [] },
];

const groupedModels: ProviderModelDescriptor[] = [
  { id: 'default', displayName: 'default', description: '', isDefault: true, supportedReasoningEfforts: [] },
  { id: 'opus', displayName: 'opus', description: 'Opus 5.5', isDefault: false, supportedReasoningEfforts: [], family: 'opus' },
  { id: 'claude-opus-5-5', displayName: 'Opus 5.5', description: '', isDefault: false, supportedReasoningEfforts: [], family: 'opus' },
  { id: 'claude-opus-4-6', displayName: 'Opus 4.6', description: '', isDefault: false, supportedReasoningEfforts: [], family: 'opus' },
  { id: 'sonnet', displayName: 'sonnet', description: 'Sonnet 5.5', isDefault: false, supportedReasoningEfforts: [], family: 'sonnet' },
  { id: 'claude-sonnet-5-5', displayName: 'Sonnet 5.5', description: '', isDefault: false, supportedReasoningEfforts: [], family: 'sonnet' },
];

function Harness({ items, onSelectModel }: { items: ProviderModelDescriptor[]; onSelectModel: (id: string) => void }) {
  const [currentModel, setCurrentModel] = useState('claude-opus');
  return createElement(ModelReasoningCard, {
    currentModel,
    currentModelDescriptor: items.find(item => item.id === currentModel),
    modelCatalog: [] as TodeXSession['modelCatalog'],
    providerModels: items,
    supportedReasoningEfforts: [],
    currentReasoningEffort: null,
    displayedReasoningEffort: null,
    onSelectModel: (id: string) => { onSelectModel(id); setCurrentModel(id); },
    onSelectReasoningEffort: vi.fn(),
  });
}

function renderCard({ items = models }: { items?: ProviderModelDescriptor[] } = {}) {
  const onSelectModel = vi.fn();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(createElement(Harness, { items, onSelectModel })));
  return { onSelectModel };
}

const ITEM = '[role="menuitemradio"], [role="menuitem"]';
const pickerDialog = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="选择模型"]');
const trigger = () => document.querySelector<HTMLElement>('button[aria-label="选择模型"]')!;
const searchInput = () => document.querySelector<HTMLInputElement>('input[aria-label="搜索模型"]');
const menuItems = (menuLabel: string) =>
  [...(document.querySelector(`[role="menu"][aria-label="${menuLabel}"]`)?.querySelectorAll<HTMLElement>(ITEM) ?? [])];
const options = () => menuItems('选择模型');
const familyItems = () => menuItems('模型系列');
const versionItems = () => [...document.querySelectorAll<HTMLElement>(`[data-model-pane="versions"] :is(${ITEM})`)];
const emptyStateText = () => (pickerDialog()?.querySelector('[role="menu"]') ? null : pickerDialog()?.textContent ?? null);
const dropdownOpen = () => pickerDialog() !== null;

async function openPicker() {
  await act(async () => { trigger().click(); });
  // The picker focuses its search field on the next animation frame.
  await act(async () => { await new Promise(resolve => requestAnimationFrame(() => resolve(undefined))); });
  expect(searchInput(), 'search input').toBeTruthy();
}

async function search(value: string) {
  const input = searchInput()!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
}

function pressKey(target: EventTarget, key: string) {
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true }));
}

it('opens with the search field focused and filters options case-insensitively without selecting', async () => {
  const { onSelectModel } = renderCard();
  await openPicker();
  expect(options()).toHaveLength(3);
  expect(document.activeElement).toBe(searchInput());
  await search('  CLAUDE  ');
  const filtered = options();
  expect(filtered).toHaveLength(2);
  expect(filtered.every(option => option.textContent?.includes('Claude'))).toBe(true);
  expect(trigger().textContent).toContain('Claude Opus 5 Medium');
  expect(onSelectModel).not.toHaveBeenCalled();
  await search('   ');
  expect(options()).toHaveLength(3);
});

it('shows an empty state, supports clearing, selects by click, and resets on reopen', async () => {
  const { onSelectModel } = renderCard();
  await openPicker();
  await search('no-such-model');
  expect(options()).toHaveLength(0);
  expect(emptyStateText()).toContain('未找到匹配的模型');
  const clear = document.querySelector<HTMLButtonElement>('button[aria-label="清除搜索"]')!;
  expect(clear).toBeTruthy();
  await act(async () => { clear.click(); });
  expect(searchInput()!.value).toBe('');
  expect(options()).toHaveLength(3);
  expect(onSelectModel).not.toHaveBeenCalled();
  const gpt = options().find(option => option.textContent?.includes('GPT Astra'))!;
  expect(gpt).toBeTruthy();
  await act(async () => { gpt.click(); });
  expect(onSelectModel).toHaveBeenCalledExactlyOnceWith('gpt-astra');
  expect(dropdownOpen()).toBe(false);
  expect(trigger().textContent).toContain('GPT Astra');
  await openPicker();
  expect(searchInput()!.value).toBe('');
  expect(options()).toHaveLength(3);
  const selected = options().find(option => option.getAttribute('data-selected') === 'true');
  expect(selected?.textContent).toContain('GPT Astra');
});

it('selects via ArrowDown + Enter and closes on Escape without selecting', async () => {
  const { onSelectModel } = renderCard();
  await openPicker();
  await search('Sonnet');
  expect(options()).toHaveLength(1);
  await act(async () => { pressKey(searchInput()!, 'ArrowDown'); });
  await act(async () => { pressKey(document.activeElement ?? searchInput()!, 'Enter'); });
  expect(onSelectModel).toHaveBeenCalledExactlyOnceWith('claude-sonnet');
  expect(dropdownOpen()).toBe(false);
  await openPicker();
  await search('gpt');
  expect(options()).toHaveLength(1);
  const input = searchInput()!;
  await act(async () => { pressKey(input, 'Escape'); });
  if (dropdownOpen()) {
    expect(searchInput()!.value).toBe('');
    await act(async () => { pressKey(document.activeElement ?? input, 'Escape'); });
  }
  expect(dropdownOpen()).toBe(false);
  expect(onSelectModel).toHaveBeenCalledTimes(1);
  await openPicker();
  expect(searchInput()!.value).toBe('');
  expect(options()).toHaveLength(3);
});

it('renders the empty state for an empty catalog and keeps search usable', async () => {
  const { onSelectModel } = renderCard({ items: [] });
  await openPicker();
  expect(options()).toHaveLength(0);
  expect(emptyStateText()).toContain('未找到匹配的模型');
  await search('claude');
  expect(searchInput()!.value).toBe('claude');
  expect(options()).toHaveLength(0);
  expect(onSelectModel).not.toHaveBeenCalled();
});

it('groups family-tagged models into a two-pane family/version picker', async () => {
  const { onSelectModel } = renderCard({ items: groupedModels });
  await openPicker();
  // Left pane: untagged entries plus one row per family.
  expect(familyItems().map(item => item.textContent)).toEqual(['default', 'Opus', 'Sonnet']);
  // Right pane defaults to the first family, offering the alias then versions.
  expect(versionItems().map(item => item.textContent)).toEqual(['最新Opus 5.5', 'Opus 5.5', 'Opus 4.6']);

  // Picking a family row keeps the picker open and swaps the version pane.
  await act(async () => { familyItems()[2].click(); });
  expect(dropdownOpen()).toBe(true);
  expect(versionItems().map(item => item.textContent)).toEqual(['最新Sonnet 5.5', 'Sonnet 5.5']);

  // Clicking a version selects its concrete id and closes the picker.
  await act(async () => { versionItems()[1].click(); });
  expect(onSelectModel).toHaveBeenCalledExactlyOnceWith('claude-sonnet-5-5');
  expect(dropdownOpen()).toBe(false);

  // The family alias selects as the "latest" entry.
  await openPicker();
  await act(async () => { versionItems()[0].click(); });
  expect(onSelectModel).toHaveBeenCalledTimes(2);
  expect(onSelectModel).toHaveBeenLastCalledWith('sonnet');

  // Searching flattens the hierarchy into a single filtered list.
  await openPicker();
  await search('opus');
  expect(document.querySelector('[data-model-pane="versions"]')).toBeNull();
  const flat = options();
  expect(flat.map(option => option.textContent)).toEqual(['opus', 'Opus 5.5', 'Opus 4.6']);
});

it('labels vendor families with display names and lists their models without a latest entry', async () => {
  const vendorModels: ProviderModelDescriptor[] = [
    { id: 'zai/glm-5.3', displayName: 'GLM 5.3', description: '', isDefault: true, supportedReasoningEfforts: [], family: 'zai' },
    { id: 'zai/glm-5', displayName: 'GLM 5', description: '', isDefault: false, supportedReasoningEfforts: [], family: 'zai' },
    { id: 'openai/gpt-6', displayName: 'GPT 6', description: '', isDefault: false, supportedReasoningEfforts: [], family: 'openai' },
  ];
  const { onSelectModel } = renderCard({ items: vendorModels });
  await openPicker();
  // Vendor ids render under their display names; zai is the current family.
  expect(familyItems().map(item => item.textContent)).toEqual(['Z.ai', 'OpenAI']);
  expect(versionItems().map(item => item.textContent)).toEqual(['GLM 5.3', 'GLM 5']);
  await act(async () => { versionItems()[1].click(); });
  expect(onSelectModel).toHaveBeenCalledExactlyOnceWith('zai/glm-5');
});

const thirdPartyPinned: ProviderModelDescriptor[] = [
  { id: 'fw/deepseek-1214', displayName: 'deepseek-1214', description: 'Custom model', isDefault: true, pinned: true, supportedReasoningEfforts: ['low', 'medium', 'high'] },
  { id: 'fw/glm-5p3', displayName: 'glm-5p3', description: 'Custom Opus model', isDefault: false, pinned: true, supportedReasoningEfforts: ['low', 'medium', 'high'] },
];

const thirdPartyExtra: ProviderModelDescriptor[] = [
  { id: 'fw/kimi-pro', displayName: 'kimi-pro', description: 'Claude gateway model', isDefault: false, supportedReasoningEfforts: ['low', 'medium', 'high'] },
  { id: 'fw/qwen4-max', displayName: 'qwen4-max', description: 'Claude gateway model', isDefault: false, supportedReasoningEfforts: ['low', 'medium', 'high'] },
];

it('shows pinned models first, lazy-loads extra models on "显示更多", and collapses back', async () => {
  const onLoadMore = vi.fn();

  function LazyHarness() {
    const [items, setItems] = useState(thirdPartyPinned);
    const [hasMore, setHasMore] = useState(true);
    return createElement(ModelReasoningCard, {
      currentModel: thirdPartyPinned[0].id,
      currentModelDescriptor: thirdPartyPinned[0],
      modelCatalog: [] as TodeXSession['modelCatalog'],
      providerModels: items,
      hasMoreModels: hasMore,
      isLoadingMoreModels: false,
      onLoadMoreModels: () => {
        onLoadMore();
        setItems([...thirdPartyPinned, ...thirdPartyExtra]);
        setHasMore(false);
      },
      supportedReasoningEfforts: ['low', 'medium', 'high'],
      currentReasoningEffort: 'high',
      displayedReasoningEffort: 'high',
      onSelectModel: vi.fn(),
      onSelectReasoningEffort: vi.fn(),
    });
  }

  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => { root.render(createElement(LazyHarness)); });

  await openPicker();
  expect(options().map(option => option.textContent)).toEqual(['deepseek-1214', 'glm-5p3']);
  expect(onLoadMore).not.toHaveBeenCalled();

  const showMore = [...document.body.querySelectorAll('button')].find(button => button.textContent?.includes('显示更多'));
  expect(showMore).toBeTruthy();
  await act(async () => { showMore!.click(); });
  expect(onLoadMore).toHaveBeenCalledTimes(1);
  expect(options().map(option => option.textContent)).toEqual(['deepseek-1214', 'glm-5p3', 'kimi-pro', 'qwen4-max']);

  const collapse = [...document.body.querySelectorAll('button')].find(button => button.textContent?.includes('收起'));
  expect(collapse).toBeTruthy();
  await act(async () => { collapse!.click(); });
  expect(options().map(option => option.textContent)).toEqual(['deepseek-1214', 'glm-5p3']);

  const showMoreAgain = [...document.body.querySelectorAll('button')].find(button => button.textContent?.includes('显示更多 (2)'));
  expect(showMoreAgain).toBeTruthy();
  await act(async () => { showMoreAgain!.click(); });
  expect(onLoadMore).toHaveBeenCalledTimes(1);
  expect(options().map(option => option.textContent)).toEqual(['deepseek-1214', 'glm-5p3', 'kimi-pro', 'qwen4-max']);
});

it('auto-expands when the currently selected model is an unpinned extra model', async () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      createElement(ModelReasoningCard, {
        currentModel: thirdPartyExtra[0].id,
        currentModelDescriptor: thirdPartyExtra[0],
        modelCatalog: [] as TodeXSession['modelCatalog'],
        providerModels: [...thirdPartyPinned, ...thirdPartyExtra],
        hasMoreModels: false,
        supportedReasoningEfforts: ['low', 'medium', 'high'],
        currentReasoningEffort: 'high',
        displayedReasoningEffort: 'high',
        onSelectModel: vi.fn(),
        onSelectReasoningEffort: vi.fn(),
      }),
    );
  });

  await openPicker();
  expect(options().map(option => option.textContent)).toEqual(['deepseek-1214', 'glm-5p3', 'kimi-pro', 'qwen4-max']);
});

const shanhaiDialog = () => document.querySelector<HTMLElement>('[role="dialog"][aria-label="山海经模型周期表"]');
const shanhaiCells = () => [...(shanhaiDialog()?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ?? [])];

function pointer(type: string, target: EventTarget) {
  const init = { bubbles: true, cancelable: true, composed: true, pointerId: 1, pointerType: 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, width: 1, height: 1, pressure: 0.5, detail: 1, isPrimary: true };
  const Event = typeof PointerEvent === 'function' ? PointerEvent : MouseEvent;
  target.dispatchEvent(new Event(type, init));
}

/** Holds the trigger down for `ms`, then releases it over the trigger. */
async function holdTrigger(ms: number) {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    await act(async () => { pointer('pointerdown', trigger()); });
    await act(async () => { vi.advanceTimersByTime(ms); });
    await act(async () => {
      pointer('pointerup', trigger());
      trigger().dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, detail: 1 }));
    });
  } finally {
    vi.useRealTimers();
  }
}

it('opens the 山海经 table on a long press instead of the regular picker', async () => {
  const { onSelectModel } = renderCard();
  await holdTrigger(600);
  expect(shanhaiDialog()).toBeTruthy();
  expect(dropdownOpen()).toBe(false);
  const cells = shanhaiCells();
  expect(cells).toHaveLength(88);
  // Every model is dealt onto at least one cell.
  for (const model of models) {
    expect(cells.some(cell => cell.getAttribute('aria-label')?.endsWith(`：${model.displayName}`))).toBe(true);
  }
  // The current model starts selected; picking a cell only previews it.
  expect(cells.find(cell => cell.checked)?.getAttribute('aria-label')).toMatch(/：Claude Opus 5 Medium$/);
  const gpt = cells.find(cell => cell.getAttribute('aria-label')?.endsWith('：GPT Astra'))!;
  await act(async () => { gpt.click(); });
  expect(onSelectModel).not.toHaveBeenCalled();
  expect(shanhaiDialog()!.textContent).toContain('GPT Astra');
  const confirm = [...shanhaiDialog()!.querySelectorAll('button')].find(button => button.textContent === '选择模型')!;
  await act(async () => { confirm.click(); });
  expect(onSelectModel).toHaveBeenCalledExactlyOnceWith('gpt-astra');
  expect(shanhaiDialog()).toBeNull();
  expect(trigger().textContent).toContain('GPT Astra');
});

it('keeps a short press on the regular picker', async () => {
  renderCard();
  await holdTrigger(100);
  expect(shanhaiDialog()).toBeNull();
  expect(dropdownOpen()).toBe(true);
});

it('does not open the 山海经 table without models', async () => {
  renderCard({ items: [] });
  await holdTrigger(600);
  expect(shanhaiDialog()).toBeNull();
});
