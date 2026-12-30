import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIVE_TRANSCRIPT_MAX_BYTES } from '@todex/protocol/liveTranscript';
import type { PromptUploadChunkResult } from '@todex/protocol/promptUploads';
import { LIVE_TRANSCRIPT_REFRESH_DELAY_MS, LiveTranscripts, type LiveTranscriptDeps } from '../../src/renderer/session/liveTranscripts';
import type { ConversationRecord } from '../../src/renderer/session/helpers';

const record = (id: string, extra: Partial<ConversationRecord> = {}) => ({
  id, workspaceId: 'w', title: id === 'main' ? 'Main' : 'Side', lastSequence: 0, ...extra,
}) as ConversationRecord;

function setup(overrides: Partial<LiveTranscriptDeps> = {}) {
  const records = new Map<string, ConversationRecord>([['main', record('main', { lastSequence: 4 })], ['side', record('side')]]);
  let uploads = 0;
  const calls: string[] = [];
  const saved: unknown[] = [];
  const stored = (id: string, name: string, size: number): PromptUploadChunkResult => ({
    uploadId: id, path: `/tmp/todex/file/${id}/${name}`, name, mimeType: 'text/markdown', sizeBytes: size,
  });
  const deps: LiveTranscriptDeps = {
    conversation: (id) => records.get(id),
    backendId: () => 'b1',
    isPrivate: (conversation) => conversation.ephemeral === true,
    exportMarkdown: vi.fn(async (id: string, maxBytes: number) => {
      calls.push(`export:${id}:${maxBytes}`);
      return `# ${records.get(id)?.title} @${records.get(id)?.lastSequence}`;
    }),
    upload: vi.fn(async (_id: string, name: string, blob: Blob) => {
      uploads += 1;
      calls.push(`upload:${name}`);
      return stored(`u${uploads}`, name, blob.size);
    }),
    replace: vi.fn(async (_id: string, upload, bytes: Uint8Array) => {
      calls.push(`replace:${upload.uploadId}`);
      return stored(upload.uploadId, upload.name, bytes.length);
    }),
    refreshable: () => true,
    save: (links) => { saved.push(links); },
    ...overrides,
  };
  const transcripts = new LiveTranscripts();
  transcripts.setDeps(deps);
  return { transcripts, records, calls, saved, deps };
}

afterEach(() => { vi.useRealTimers(); });

describe('live transcripts', () => {
  it('uploads the source once, then replaces the same file as it moves on', async () => {
    const { transcripts, records, calls } = setup();
    expect(transcripts.link('side', 'main')).toBeNull();
    const first = await transcripts.sync('side');
    expect(calls).toEqual([`export:main:${LIVE_TRANSCRIPT_MAX_BYTES}`, 'upload:Main (live).md']);
    expect(first?.upload?.path).toBe('/tmp/todex/file/u1/Main (live).md');
    expect(first?.syncedSequence).toBe(4);

    // Up to date: nothing is exported again.
    await transcripts.sync('side');
    expect(calls).toHaveLength(2);

    records.set('main', record('main', { lastSequence: 9 }));
    const second = await transcripts.sync('side');
    expect(calls.slice(2)).toEqual([`export:main:${LIVE_TRANSCRIPT_MAX_BYTES}`, 'replace:u1']);
    expect(second?.upload?.path).toBe(first?.upload?.path);
    expect(second?.syncedSequence).toBe(9);
  });

  it('announces the file until a prompt carried its path', async () => {
    const { transcripts } = setup();
    transcripts.link('side', 'main');
    expect(transcripts.promptContent('side')).toEqual([]);
    const link = await transcripts.sync('side');
    const content = transcripts.promptContent('side');
    expect(content).toHaveLength(2);
    expect(content[1]).toEqual({ type: 'file', path: link!.upload!.path, name: 'Main (live).md' });
    transcripts.announced('side', link!.upload!.path);
    expect(transcripts.promptContent('side')).toEqual([]);
  });

  it('starts a new file when the backend cannot replace one', async () => {
    const { transcripts, records, calls } = setup({
      replace: vi.fn(async () => { throw Object.assign(new Error('conflict'), { httpStatus: 409 }); }),
    });
    transcripts.link('side', 'main');
    const first = await transcripts.sync('side');
    transcripts.announced('side', first!.upload!.path);
    records.set('main', record('main', { lastSequence: 5 }));
    const second = await transcripts.sync('side');
    expect(calls.filter((call) => call.startsWith('upload:'))).toHaveLength(2);
    expect(second!.upload!.path).not.toBe(first!.upload!.path);
    // The new path is announced on the next prompt.
    expect(transcripts.promptContent('side')).toHaveLength(2);
  });

  it('refuses private, self, missing and cross-backend sources', () => {
    const { transcripts, records } = setup({ backendId: (id) => (id === 'other' ? 'b2' : 'b1') });
    records.set('secret', record('secret', { ephemeral: true }));
    records.set('other', record('other'));
    expect(transcripts.link('side', 'side')).toBe('self');
    expect(transcripts.link('side', 'gone')).toBe('missing');
    expect(transcripts.link('side', 'secret')).toBe('private');
    expect(transcripts.link('side', 'other')).toBe('backend');
    expect(transcripts.get('side')).toBeUndefined();
  });

  it('relinking to another source drops the old file and path', async () => {
    const { transcripts, records } = setup();
    records.set('second', record('second', { title: 'Second' }));
    transcripts.link('side', 'main');
    const first = await transcripts.sync('side');
    transcripts.announced('side', first!.upload!.path);
    transcripts.link('side', 'second');
    expect(transcripts.get('side')).toEqual({ sourceConversationId: 'second', sourceTitle: 'Second' });
    const next = await transcripts.sync('side');
    expect(next!.upload!.name).toBe('Second (live).md');
    expect(next!.upload!.path).not.toBe(first!.upload!.path);
  });

  it('runs one sync per side conversation at a time', async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const exportMarkdown = vi.fn(async () => { await gate; return '# Main'; });
    const { transcripts } = setup({ exportMarkdown });
    transcripts.link('side', 'main');
    const one = transcripts.sync('side');
    const two = transcripts.sync('side');
    release();
    await Promise.all([one, two]);
    // The second caller waited and found the file current.
    expect(exportMarkdown).toHaveBeenCalledTimes(1);
  });

  it('refreshes stale files of refreshable side chats after a quiet period', async () => {
    vi.useFakeTimers();
    const refreshable = vi.fn((id: string) => id === 'side');
    const { transcripts, records, deps } = setup({ refreshable });
    transcripts.link('side', 'main');
    await transcripts.sync('side');
    records.set('main', record('main', { lastSequence: 6 }));
    transcripts.scheduleRefresh();
    transcripts.scheduleRefresh();
    await vi.advanceTimersByTimeAsync(LIVE_TRANSCRIPT_REFRESH_DELAY_MS - 1);
    expect(deps.replace).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(deps.replace).toHaveBeenCalledTimes(1);
    expect(transcripts.get('side')?.syncedSequence).toBe(6);
  });

  it('persists, prunes and restores links', async () => {
    const { transcripts, saved } = setup();
    transcripts.link('side', 'main');
    await transcripts.sync('side');
    const persisted = saved[saved.length - 1];
    const restored = new LiveTranscripts();
    restored.hydrate(JSON.parse(JSON.stringify(persisted)));
    expect(restored.get('side')).toEqual(transcripts.get('side'));
    transcripts.prune(new Set(['main']));
    expect(transcripts.get('side')).toBeUndefined();
    expect(saved[saved.length - 1]).toEqual({});
  });

  it('CONV-05: shares one export across sibling side chats at same high-water, skips replace on unchanged content, and propagates transient 5xx replace failures', async () => {
    const records = new Map<string, ConversationRecord>([
      ['main', record('main', { lastSequence: 4 })],
      ['side1', record('side1')],
      ['side2', record('side2')],
    ]);
    let markdownBody = '# Main content';
    const exportMarkdown = vi.fn(async () => markdownBody);
    const { transcripts, deps } = setup({
      conversation: (id) => records.get(id),
      exportMarkdown,
    });
    transcripts.link('side1', 'main');
    transcripts.link('side2', 'main');

    // Concurrent syncs of two sibling side chats share a single exportMarkdown call.
    await Promise.all([transcripts.sync('side1'), transcripts.sync('side2')]);
    expect(exportMarkdown).toHaveBeenCalledTimes(1);
    expect(deps.upload).toHaveBeenCalledTimes(2);

    // Sequence advances (e.g. non-transcript status event) without changing Markdown text:
    // replace and upload are both skipped while syncedSequence advances.
    records.set('main', record('main', { lastSequence: 5 }));
    await transcripts.sync('side1');
    expect(exportMarkdown).toHaveBeenCalledTimes(2);
    expect(deps.replace).not.toHaveBeenCalled();
    expect(deps.upload).toHaveBeenCalledTimes(2);
    expect(transcripts.get('side1')?.syncedSequence).toBe(5);

    // Transient 503 on replace propagates instead of silently creating a duplicate upload.
    markdownBody = '# Main updated content';
    records.set('main', record('main', { lastSequence: 6 }));
    vi.mocked(deps.replace).mockRejectedValueOnce(Object.assign(new Error('unavailable'), { httpStatus: 503 }));
    await expect(transcripts.sync('side1')).rejects.toThrow('unavailable');
    expect(deps.upload).toHaveBeenCalledTimes(2);
  });

  it('CONV-05: serializes 1 running + 2 waiting syncs on same sideId, invalidates export cache on title change, and aborts before upload on unlink', async () => {
    const records = new Map<string, ConversationRecord>([
      ['main', record('main', { title: 'Title A', lastSequence: 4 })],
      ['side', record('side')],
    ]);
    let activeExports = 0;
    let peakExports = 0;
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve; });
    let exportCalls = 0;
    const exportMarkdown = vi.fn(async () => {
      exportCalls += 1;
      activeExports += 1;
      peakExports = Math.max(peakExports, activeExports);
      try {
        if (exportCalls === 1) await firstGate;
        return `# ${records.get('main')?.title} @${records.get('main')?.lastSequence}`;
      } finally {
        activeExports -= 1;
      }
    });
    const { transcripts, deps } = setup({
      conversation: (id) => records.get(id),
      exportMarkdown,
    });
    transcripts.link('side', 'main');

    // 1 running + 2 waiting callers on the same sideId must execute strictly serially.
    const p1 = transcripts.sync('side');
    const p2 = transcripts.sync('side');
    const p3 = transcripts.sync('side');
    releaseFirst();
    await Promise.all([p1, p2, p3]);
    expect(peakExports).toBe(1);
    expect(exportMarkdown).toHaveBeenCalledTimes(1);

    // Changing title at the SAME sequence invalidates export cache and replaces the file.
    records.set('main', record('main', { title: 'Title B', lastSequence: 4 }));
    await transcripts.sync('side');
    expect(exportMarkdown).toHaveBeenCalledTimes(2);
    expect(deps.replace).toHaveBeenCalledTimes(1);

    // Unlinking while an export is in flight aborts BEFORE issuing replace or upload.
    let releaseUnlinkExport!: () => void;
    const unlinkGate = new Promise<void>((resolve) => { releaseUnlinkExport = resolve; });
    exportMarkdown.mockImplementationOnce(async () => {
      await unlinkGate;
      return '# After unlink';
    });
    records.set('main', record('main', { title: 'Title B', lastSequence: 9 }));
    const staleSync = transcripts.sync('side');
    await Promise.resolve();
    transcripts.unlink('side');
    releaseUnlinkExport();
    await staleSync;
    expect(deps.replace).toHaveBeenCalledTimes(1);
    expect(deps.upload).toHaveBeenCalledTimes(1);
    expect(transcripts.get('side')).toBeUndefined();
  });
});
