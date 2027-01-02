import { TerminalStreamStore } from '@todex/protocol/terminalStream';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import * as React from 'react';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { V2ApiClient } from '@todex/protocol/v2';
import { WorkbenchPanel } from '../../src/renderer/screens/WorkbenchPanel';
import { WorkspaceFilePreview, type PreviewFile, type WorkspaceFileSaveOutcome } from '../../src/renderer/components/WorkspaceFilePreview';
import { buildConflictMergeDocument, conflictMarkersRemain } from '../../src/renderer/session/helpers';
import type { TodeXSession } from '../../src/renderer/session/useTodeXSession';
import type { OpenPanelOptions, WorkbenchTab } from '../../src/renderer/lib/panels';
import { withStores } from './helpers/sessionStores';

vi.hoisted(() => {
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false, media: '', onchange: null });
  globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
  HTMLElement.prototype.scrollIntoView ??= () => {};
});
vi.mock('../../src/renderer/components/XtermTerminal', () => ({ XtermTerminal: () => null }));

let root: Root;
let container: HTMLDivElement;
let stored: unknown;
const storeGet = vi.fn(async () => stored);
const storeSet = vi.fn(async () => undefined);
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAAB';
const session = withStores({
  activeConversation: { id: 'conversation' },
  activeWorkspace: { id: 'workspace', path: '/workspace' },
  settings: { serverUrl: 'https://backend.test', deviceSecret: 'test-secret' },
  terminalById: {}, terminalStreams: new TerminalStreamStore(), connectionState: 'closed', connectionHealth: { latencyMs: null },
  settingsForBackend(this: { settings: unknown }) { return this.settings; }, backendConnections: [], backendLinkStatus: {}, v2ProvidersByBackend: {},
}) as unknown as TodeXSession;

beforeAll(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true, React }); });
beforeEach(() => {
  stored = undefined;
  Object.assign(window, { todexWeb: { store: { get: storeGet, set: storeSet } } });
  vi.spyOn(V2ApiClient.prototype, 'listWorkspaceEntries').mockResolvedValue({ entries: [] } as never);
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});
afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.localStorage.clear();
  vi.restoreAllMocks();
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function imageFile(path: string): PreviewFile {
  return { name: path.split('/').pop(), path, mimeType: 'image/png', dataUrl: png };
}
// Tab headers are icon-only buttons; the label lives on `aria-label` ("文件预览 /path").
function tabButtons(prefix: string) {
  return [...container.querySelectorAll<HTMLElement>('button[aria-label]')]
    .filter(node => node.getAttribute('aria-label')?.startsWith(prefix));
}
function tabButton(prefix: string) {
  return tabButtons(prefix)[0];
}
async function renderWorkbench(target: OpenPanelOptions, onTabChange = vi.fn(), tab: WorkbenchTab = 'file-preview') {
  await act(async () => { root.render(createElement(WorkbenchPanel, { session, tab, target, onTabChange })); });
  return onTabChange;
}
async function renderPreview(file: PreviewFile | null) {
  await act(async () => { root.render(createElement(WorkspaceFilePreview, { file })); });
}

describe('File preview open requests', () => {
  it('creates a dedicated file-preview tab from empty storage and previews the requested backend image', async () => {
    const read = vi.spyOn(V2ApiClient.prototype, 'readWorkspaceFile').mockResolvedValue(imageFile('/workspace/shot.png') as never);
    await renderWorkbench({ filePath: '/workspace/shot.png' });
    expect(storeGet).toHaveBeenCalled();
    expect(read).toHaveBeenCalledExactlyOnceWith('/workspace/shot.png');
    expect(container.querySelector('img')?.getAttribute('src')).toBe(png);
    expect(container.querySelector('img')?.getAttribute('alt')).toBe('shot.png');
    expect(tabButton('文件预览')).toBeTruthy();
    expect(container.textContent).not.toContain('暂无打开的标签');
  });

  it('honors the explicit file target when storage restores an active terminal', async () => {
    stored = { items: [{ id: 'terminal-old', type: 'terminal', title: '终端 1' }], activeId: 'terminal-old' };
    const read = vi.spyOn(V2ApiClient.prototype, 'readWorkspaceFile').mockResolvedValue(imageFile('/workspace/shot.png') as never);
    const onTabChange = await renderWorkbench({ filePath: '/workspace/shot.png' });
    expect(onTabChange).not.toHaveBeenCalledWith('terminal');
    expect(read).toHaveBeenCalledWith('/workspace/shot.png');
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.closest('.hidden')).toBeNull();
    expect(tabButton('终端')).toBeTruthy();
    expect(tabButton('文件预览')).toBeTruthy();
  });

  it('opens separate file-preview tabs for different files and keeps the latest active', async () => {
    const a = deferred<PreviewFile>();
    const b = deferred<PreviewFile>();
    vi.spyOn(V2ApiClient.prototype, 'readWorkspaceFile').mockImplementation(path => (path.endsWith('a.png') ? a.promise : b.promise) as never);
    const onTabChange = vi.fn();
    await renderWorkbench({ filePath: '/workspace/a.png' }, onTabChange);
    await renderWorkbench({ filePath: '/workspace/b.png' }, onTabChange);
    await act(async () => { b.resolve(imageFile('/workspace/b.png')); });
    await act(async () => { a.resolve(imageFile('/workspace/a.png')); });
    expect(tabButtons('文件预览')).toHaveLength(2);
    const visibleImages = [...container.querySelectorAll('img')].filter(img => !img.closest('.hidden'));
    expect(visibleImages).toHaveLength(1);
    expect(visibleImages[0]?.alt).toBe('b.png');
  });

  it('focuses and refreshes the existing file-preview tab when the same path is opened again', async () => {
    const read = vi.spyOn(V2ApiClient.prototype, 'readWorkspaceFile').mockResolvedValue(imageFile('/workspace/shot.png') as never);
    const onTabChange = vi.fn();
    await renderWorkbench({ filePath: '/workspace/shot.png' }, onTabChange);
    await renderWorkbench({ filePath: '/workspace/shot.png' }, onTabChange);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read).toHaveBeenLastCalledWith('/workspace/shot.png');
    expect(tabButtons('文件预览')).toHaveLength(1);
    expect(container.querySelectorAll('img')).toHaveLength(1);
  });

  it('blocks incompatible formats before reading from the backend and displays an incompatible notice', async () => {
    const read = vi.spyOn(V2ApiClient.prototype, 'readWorkspaceFile');
    await renderWorkbench({ filePath: '/workspace/payload.pdf' });
    expect(read).not.toHaveBeenCalled();
    expect(container.textContent).toContain('格式不兼容，无法预览');
    expect(container.textContent).toContain('.pdf');
  });

  it('keeps the Files tab directory-only with no inline preview pane', async () => {
    stored = { items: [{ id: 'files-1', type: 'files', title: '文件 1' }], activeId: 'files-1' };
    vi.spyOn(V2ApiClient.prototype, 'listWorkspaceEntries').mockResolvedValue({
      entries: [
        { name: 'src', path: 'src', kind: 'directory' },
        { name: 'README.md', path: 'README.md', kind: 'file' },
      ],
    } as never);
    await renderWorkbench({}, vi.fn(), 'files');
    expect(container.textContent).toContain('README.md');
    expect(container.textContent).not.toContain('选择文件预览');
  });
});

describe('WorkspaceFilePreview', () => {
  it('distinguishes an empty text file from an unsupported binary file', async () => {
    await renderPreview({ path: '/workspace/empty.txt', mimeType: 'text/plain', text: '' });
    expect(container.textContent).toContain('此文件为空');
    await renderPreview({ path: '/workspace/archive.zip', mimeType: 'application/zip' });
    expect(container.textContent).toContain('格式不兼容，无法预览');
    expect(container.textContent).not.toContain('此文件为空');
  });

  it('renders Markdown as formatted content and escapes raw HTML / blocks javascript links', async () => {
    await renderPreview({
      path: '/workspace/README.md',
      mimeType: 'text/markdown',
      text: '# Preview heading\n\n**Formatted content**\n\n<script>alert(1)</script>\n\n[Click](javascript:alert(1))',
    });
    expect(container.querySelector('h1')?.textContent).toBe('Preview heading');
    expect(container.querySelector('strong')?.textContent).toBe('Formatted content');
    expect(container.querySelector('script')).toBeNull();
    const link = container.querySelector('a');
    expect(link?.getAttribute('href')).not.toContain('javascript:');
  });

  it('rejects SVG data URLs and NUL-byte disguised text files as incompatible', async () => {
    await renderPreview({
      path: '/workspace/icon.svg',
      mimeType: 'image/svg+xml',
      dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+',
    });
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('需要桌面端浏览器预览');

    await renderPreview({
      path: '/workspace/fake.txt',
      mimeType: 'text/plain',
      text: 'MZ\u0000\u0001binary payload',
    });
    expect(container.textContent).toContain('格式不兼容，无法预览');
  });

  it.each([undefined, 'https://other.test/shot.png', 'data:image/jpeg;base64,AAAA'])('shows a graceful fallback for an unavailable or mismatched image payload (%s)', async dataUrl => {
    await renderPreview({ path: '/workspace/shot.png', mimeType: 'image/png', dataUrl });
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('当前后端未返回图片预览');
  });

  it('shows a selection prompt with no file selected', async () => {
    await renderPreview(null);
    expect(container.textContent).toContain('选择文件预览');
  });
});

describe('WorkspaceFilePreview edit mode', () => {
  const textFile = (text = 'line one\nline two\n'): PreviewFile => ({ path: '/workspace/a.txt', mimeType: 'text/plain', text });

  function pressButton(label: string, scope: ParentNode = container) {
    const button = [...scope.querySelectorAll('button')].find(node => node.textContent?.includes(label));
    expect(button, `button ${label}`).toBeTruthy();
    act(() => { button!.click(); });
    return button!;
  }

  function setTextarea(textarea: HTMLTextAreaElement, value: string) {
    const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!;
    act(() => {
      setter.call(textarea, value);
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
  }

  it('stays read-only without a save handler', async () => {
    await renderPreview(textFile());
    expect(container.querySelector('textarea')).toBeNull();
    expect(container.textContent).not.toContain('编辑');
  });

  it('disables editing for incompatible formats even when a save handler is provided', async () => {
    const onSaveFile = vi.fn(async (): Promise<WorkspaceFileSaveOutcome> => 'saved');
    await act(async () => {
      root.render(createElement(WorkspaceFilePreview, {
        file: { path: '/workspace/malware.exe', mimeType: 'text/plain', text: 'fake' },
        onSaveFile,
      }));
    });
    expect(container.textContent).not.toContain('编辑');
    expect(container.textContent).toContain('格式不兼容，无法预览');
  });

  it('saves edits through compare-and-save with the loaded text as expectedText', async () => {
    const onSaveFile = vi.fn(async (): Promise<WorkspaceFileSaveOutcome> => 'saved');
    await act(async () => {
      root.render(createElement(WorkspaceFilePreview, { file: textFile(), onSaveFile, onReloadFile: async () => null }));
    });
    pressButton('编辑');
    const textarea = container.querySelector('textarea')!;
    expect(textarea.value).toBe('line one\nline two\n');
    setTextarea(textarea, 'line one\nedited\n');
    pressButton('保存');
    await act(async () => { await Promise.resolve(); });
    expect(onSaveFile).toHaveBeenCalledExactlyOnceWith('/workspace/a.txt', 'line one\nedited\n', 'line one\nline two\n');
    expect(container.querySelector('textarea')).toBeNull();
  });

  it('opens the conflict flow on 409 and adopts the merged document as the new draft', async () => {
    const onSaveFile = vi.fn(async (): Promise<WorkspaceFileSaveOutcome> => 'conflict');
    const onReloadFile = vi.fn(async () => textFile('remote change\n'));
    await act(async () => {
      root.render(createElement(WorkspaceFilePreview, { file: textFile(), onSaveFile, onReloadFile }));
    });
    pressButton('编辑');
    setTextarea(container.querySelector('textarea')!, 'local change\n');
    pressButton('保存');
    await act(async () => { await Promise.resolve(); });
    expect(document.body.textContent).toContain('文件已被修改');
    await act(async () => { pressButton('比较并合并', document.body); await Promise.resolve(); });
    expect(onReloadFile).toHaveBeenCalledWith('/workspace/a.txt');
    const mergeArea = [...document.body.querySelectorAll('textarea')].at(-1)!;
    expect(mergeArea.value).toContain('<<<<<<<');
    expect(mergeArea.value).toContain('local change');
    expect(mergeArea.value).toContain('remote change');
    const adopt = [...document.body.querySelectorAll('button')].find(node => node.textContent?.includes('采用合并结果'))!;
    act(() => { adopt.click(); });
    expect(document.body.textContent).toContain('冲突标记');
    setTextarea(mergeArea, 'resolved\n');
    act(() => { adopt.click(); });
    expect(container.querySelector('textarea')!.value).toBe('resolved\n');
    onSaveFile.mockClear();
    pressButton('保存');
    await act(async () => { await Promise.resolve(); });
    expect(onSaveFile).toHaveBeenCalledExactlyOnceWith('/workspace/a.txt', 'resolved\n', 'remote change\n');
  });

  it('warns before discarding dirty edits when switching files', async () => {
    const dirtyRef = { current: false };
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await act(async () => {
      root.render(createElement(WorkspaceFilePreview, {
        file: textFile(), onSaveFile: async () => 'saved', onDirtyChange: (dirty) => { dirtyRef.current = dirty; },
      }));
    });
    pressButton('编辑');
    setTextarea(container.querySelector('textarea')!, 'dirty');
    expect(dirtyRef.current).toBe(true);
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });
});

describe('conflict merge helpers', () => {
  it('builds a git-style conflict document', () => {
    const doc = buildConflictMergeDocument('local\n', 'remote\n', 'Local edits', 'Latest backend version');
    expect(doc).toBe('<<<<<<< Local edits\nlocal\n\n=======\nremote\n\n>>>>>>> Latest backend version');
    expect(conflictMarkersRemain(doc)).toBe(true);
    expect(conflictMarkersRemain('resolved\ntext')).toBe(false);
    expect(conflictMarkersRemain('======= ')).toBe(true);
    expect(conflictMarkersRemain('x ======= y')).toBe(false);
  });
});

describe('legacy file response compatibility', () => {
  it('does not label a PNG with generic MIME and null text as an empty file', async () => {
    await renderPreview({ path: '/workspace/modal-classic.png', mimeType: 'application/octet-stream', text: null, sizeBytes: 38542 });
    expect(container.textContent).toContain('当前后端未返回图片预览');
    expect(container.textContent).not.toContain('此文件为空');
  });
  it('recognizes image payloads by extension even with a generic MIME', async () => {
    await renderPreview({ path: '/workspace/modal-classic.PNG', mimeType: 'application/octet-stream', text: null, dataUrl: png, sizeBytes: 38542 });
    expect(container.querySelector('img')?.getAttribute('src')).toBe(png);
  });
  it('does not conflate missing binary text or unavailable text with a zero-byte file', async () => {
    await renderPreview({ path: '/workspace/archive.zip', mimeType: 'application/octet-stream', text: null, sizeBytes: 100 });
    expect(container.textContent).toContain('格式不兼容，无法预览');
    await renderPreview({ path: '/workspace/readme.txt', mimeType: 'text/plain', text: '', sizeBytes: 100 });
    expect(container.textContent).not.toContain('此文件为空');
  });
});
