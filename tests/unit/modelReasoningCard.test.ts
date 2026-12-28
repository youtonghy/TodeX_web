import { afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act, createElement, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { ProviderModelDescriptor } from '@todex/protocol/v2';
import { ModelReasoningCard } from '../../src/renderer/components/ModelReasoningCard';

vi.hoisted(() => {
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, media: '', onchange: null });
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  globalThis.CSS ??= { escape: (value: string) => value.replace(/[^a-zA-Z0-9_-]/g, character => `\\${character}`) } as typeof CSS;
});

let root: Root;
let container: HTMLDivElement;

beforeAll(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React });
});

afterEach(() => {
  act(() => root?.unmount());
  container?.remove();
  vi.restoreAllMocks();
});

const pinnedModels: ProviderModelDescriptor[] = [
  { id: 'fw/deepseek-1214', displayName: 'deepseek-1214', description: 'Custom model', isDefault: true, pinned: true, supportedReasoningEfforts: ['low', 'medium', 'high'] },
  { id: 'fw/glm-5p3', displayName: 'glm-5p3', description: 'Custom Opus model', isDefault: false, pinned: true, supportedReasoningEfforts: ['low', 'medium', 'high'] },
];

const extraModels: ProviderModelDescriptor[] = [
  { id: 'fw/kimi-pro', displayName: 'kimi-pro', description: 'Claude gateway model', isDefault: false, supportedReasoningEfforts: ['low', 'medium', 'high'] },
  { id: 'fw/qwen4-max', displayName: 'qwen4-max', description: 'Claude gateway model', isDefault: false, supportedReasoningEfforts: ['low', 'medium', 'high'] },
];

function openPicker() {
  const trigger = container.querySelector<HTMLButtonElement>('button[aria-label="选择模型"]');
  expect(trigger).not.toBeNull();
  act(() => {
    trigger!.click();
  });
}

function menuItemTexts() {
  return [...document.body.querySelectorAll('[role="menuitemradio"]')].map((el) => el.textContent?.trim());
}

it('shows pinned models first, lazy-loads extra models on "显示更多", and collapses back', () => {
  const onLoadMore = vi.fn();

  function Harness() {
    const [models, setModels] = useState(pinnedModels);
    const [hasMore, setHasMore] = useState(true);
    return createElement(ModelReasoningCard, {
      currentModel: pinnedModels[0].id,
      currentModelDescriptor: pinnedModels[0],
      modelCatalog: [],
      providerModels: models,
      hasMoreModels: hasMore,
      isLoadingMoreModels: false,
      onLoadMoreModels: () => {
        onLoadMore();
        setModels([...pinnedModels, ...extraModels]);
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
  act(() => {
    root.render(createElement(Harness));
  });

  openPicker();
  expect(menuItemTexts()).toEqual(['deepseek-1214', 'glm-5p3']);
  expect(onLoadMore).not.toHaveBeenCalled();

  const showMoreButton = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes('显示更多'));
  expect(showMoreButton).toBeTruthy();

  act(() => {
    showMoreButton!.click();
  });
  expect(onLoadMore).toHaveBeenCalledTimes(1);
  expect(menuItemTexts()).toEqual(['deepseek-1214', 'glm-5p3', 'kimi-pro', 'qwen4-max']);

  const collapseButton = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes('收起'));
  expect(collapseButton).toBeTruthy();

  act(() => {
    collapseButton!.click();
  });
  expect(menuItemTexts()).toEqual(['deepseek-1214', 'glm-5p3']);

  const expandAgainButton = [...document.body.querySelectorAll('button')].find((button) => button.textContent?.includes('显示更多 (2)'));
  expect(expandAgainButton).toBeTruthy();
  act(() => {
    expandAgainButton!.click();
  });
  // Already loaded: expands immediately without calling onLoadMore a second time.
  expect(onLoadMore).toHaveBeenCalledTimes(1);
  expect(menuItemTexts()).toEqual(['deepseek-1214', 'glm-5p3', 'kimi-pro', 'qwen4-max']);
});

it('auto-expands when the currently selected model is an unpinned extra model', () => {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root.render(
      createElement(ModelReasoningCard, {
        currentModel: extraModels[0].id,
        currentModelDescriptor: extraModels[0],
        modelCatalog: [],
        providerModels: [...pinnedModels, ...extraModels],
        hasMoreModels: false,
        supportedReasoningEfforts: ['low', 'medium', 'high'],
        currentReasoningEffort: 'high',
        displayedReasoningEffort: 'high',
        onSelectModel: vi.fn(),
        onSelectReasoningEffort: vi.fn(),
      }),
    );
  });

  openPicker();
  expect(menuItemTexts()).toEqual(['deepseek-1214', 'glm-5p3', 'kimi-pro', 'qwen4-max']);
});
