import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  attachmentsFromRequestContent, bindSentAttachmentEvents, prepareSentAttachments, projectSentAttachments, pruneSentAttachmentRecords,
  restoreSentAttachmentRecords, storedSentAttachmentRecords, type SentAttachmentRecord,
} from '../../src/renderer/session/sentAttachments';
import type { ConversationEvent } from '@todex/protocol/v2';
import { classifyV2ConversationEvent } from '@todex/protocol/mobileParity';
import { buildChatRenderItems } from '../../src/renderer/components/conversationTimeline';

const record = (requestId = 'r1', conversationId = 'c'): SentAttachmentRecord => ({
  conversationId, requestId, text: 'same prompt',
  attachments: [{ id: requestId, kind: 'image', name: `${requestId}.png`, mimeType: 'image/png', sizeBytes: 12 }],
});
const event = (eventId = 'e1', requestId = 'r1'): ConversationEvent => ({
  schemaVersion: 1, eventId, conversationId: 'server-c', sequence: 1, time: '2026-09-09T00:00:00Z',
  type: 'message.created', payload: { role: 'user', clientRequestId: requestId, turnId: 't1' },
});
const entry = (id = 'e1') => ({ id, kind: 'outgoing', conversationId: 'c', subtitle: 'same prompt', turnId: 't1' });

describe('sent attachment identity', () => {
  it('survives real event projection, grouping, and later turn events', () => {
    const userEvent = event();
    const classified = classifyV2ConversationEvent(userEvent, 'workspace')!;
    const bound = bindSentAttachmentEvents([record()], 'c', [userEvent]);
    const later: ConversationEvent[] = [
      { ...event('assistant'), type: 'message.completed', sequence: 2, payload: { role: 'assistant', content: 'done', turnId: 't1' } },
      { ...event('terminal'), type: 'turn.completed', sequence: 3, payload: { turnId: 't1' } },
    ];
    const rebound = bindSentAttachmentEvents(bound, 'c', later);
    expect(rebound).toBe(bound);
    const projected = projectSentAttachments([{ ...classified, conversationId: 'c' }], rebound, 'c');
    const rendered = buildChatRenderItems(projected);
    expect(JSON.stringify(rendered)).toContain('r1.png');
    expect(projected[0].sentAttachments).toEqual(record().attachments);
  });
  it('binds the journal event and projects the original text and attachment after replay', () => {
    const source = { ...record(), text: 'original' };
    const bound = bindSentAttachmentEvents([source], 'c', [event()]);
    expect(bound[0]).toMatchObject({ eventId: 'e1', turnId: 't1' });
    const restored = JSON.parse(JSON.stringify(bound)) as SentAttachmentRecord[];
    expect(projectSentAttachments([entry()], restored, 'c')[0]).toMatchObject({
      subtitle: 'original', sentAttachments: source.attachments,
    });
    expect(source.eventId).toBeUndefined();
  });
  it('does not confuse repeated prompt text or same-turn user messages', () => {
    const bound = bindSentAttachmentEvents([record('r1'), record('r2')], 'c', [event('e1', 'r1'), event('e2', 'r2')]);
    const result = projectSentAttachments([entry('e1'), entry('e2'), entry('other')], bound, 'c');
    expect(result.map(item => item.sentAttachments?.[0].id)).toEqual(['r1', 'r2', undefined]);
    expect(projectSentAttachments([entry()], [{ ...record(), turnId: 't1' }], 'c')[0].sentAttachments).toBeUndefined();
  });
  it('supports explicit request identity and legacy outgoing request IDs', () => {
    const result = projectSentAttachments([{ ...entry(), requestId: 'r1' }, entry('r1')], [record()], 'c');
    expect(result.every(item => item.sentAttachments?.[0].id === 'r1')).toBe(true);
  });
  it('does not attach receipts to another conversation or assistant message', () => {
    const rows = [{ ...entry('r1'), conversationId: 'other' }, { ...entry('r1'), kind: 'incoming' }];
    expect(projectSentAttachments(rows, [record()], 'c').every(item => !item.sentAttachments)).toBe(true);
    expect(bindSentAttachmentEvents([record('r1', 'other')], 'c', [event()])[0].eventId).toBeUndefined();
    expect(bindSentAttachmentEvents([record()], 'c', [{ ...event(), payload: { role: 'assistant', clientRequestId: 'r1' } }])[0].eventId).toBeUndefined();
  });
  it('ignores unrelated events and supports requestId alias', () => {
    expect(bindSentAttachmentEvents([record()], 'c', [{ ...event(), type: 'turn.started' }])[0].eventId).toBeUndefined();
    expect(bindSentAttachmentEvents([record()], 'c', [{ ...event(), payload: { role: 'human', requestId: 'r1' } }])[0].eventId).toBe('e1');
  });
  it('preserves the array identity when no binding changes', () => {
    const records = [record()];
    expect(bindSentAttachmentEvents(records, 'c', [])).toBe(records);
    expect(bindSentAttachmentEvents(records, 'c', [event('other', 'unrelated')])).toBe(records);
    const bound = bindSentAttachmentEvents(records, 'c', [event()]);
    expect(bindSentAttachmentEvents(bound, 'c', [event()])).toBe(bound);
  });
});

describe('bounded attachment receipts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('builds a sent thumbnail from draft previewUrl when dataUrl is omitted for large images', async () => {
    const loadedSources: string[] = [];
    class FakeImage {
      naturalWidth = 1600;
      naturalHeight = 900;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(value: string) {
        loadedSources.push(value);
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', FakeImage);
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: vi.fn() }),
      toDataURL: () => 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
    };
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => (
      tag === 'canvas' ? fakeCanvas as unknown as HTMLCanvasElement : origCreateElement(tag)
    )) as typeof document.createElement);

    const [receipt] = await prepareSentAttachments([{
      id: 'big-1',
      kind: 'image',
      name: 'image.png',
      mimeType: 'image/png',
      sizeBytes: 9_400_000,
      dataUrl: '',
      previewUrl: 'data:image/webp;base64,AAAA',
    }]);
    expect(loadedSources).toEqual(['data:image/webp;base64,AAAA']);
    expect(receipt).toMatchObject({
      id: 'big-1',
      kind: 'image',
      name: 'image.png',
      sizeBytes: 9_400_000,
      previewUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
    });
  });

  it('retains metadata when an image cannot be decoded and never keeps its source data', async () => {
    const result = await prepareSentAttachments([
      { ...record().attachments[0], dataUrl: 'not-an-image' },
      { ...record().attachments[0], id: 'file', kind: 'file', dataUrl: 'data:text/plain;base64,Zm9v' },
    ]);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual(record().attachments[0]);
    expect(result.every(item => !('dataUrl' in item) && !item.previewUrl)).toBe(true);
  });
  it('keeps file text content on the receipt for later preview', async () => {
    const [file] = await prepareSentAttachments([
      { id: 'f1', kind: 'file', name: 'notes.txt', mimeType: 'text/plain', sizeBytes: 5, dataUrl: 'data:text/plain;base64,aGVsbG8=', textContent: 'hello' },
    ]);
    expect(file).toMatchObject({ kind: 'file', textContent: 'hello' });
    expect(file).not.toHaveProperty('dataUrl');
    const [image] = await prepareSentAttachments([
      { id: 'i1', kind: 'image', name: 'a.png', mimeType: 'image/png', sizeBytes: 1, dataUrl: 'not-an-image', textContent: 'ignored' },
    ]);
    expect(image).not.toHaveProperty('textContent');
  });
  it('strips oversized text content but keeps text within the cap', () => {
    const records = [
      { ...record('old'), attachments: [{ ...record('old').attachments[0], kind: 'file' as const, mimeType: 'text/plain', textContent: 'x'.repeat(200 * 1024) }] },
      { ...record('new'), attachments: [{ ...record('new').attachments[0], kind: 'file' as const, mimeType: 'text/plain', textContent: 'kept' }] },
    ];
    const pruned = pruneSentAttachmentRecords(records);
    expect(pruned[0].attachments[0]).not.toHaveProperty('textContent');
    expect(pruned[1].attachments[0].textContent).toBe('kept');
  });
  it('keeps the latest 150 records and drops older previews before newer ones', () => {
    const records = Array.from({ length: 151 }, (_, index) => ({
      ...record(String(index)), attachments: [{ ...record(String(index)).attachments[0], previewUrl: 'data:image/webp;base64,' + 'a'.repeat(99 * 1024) }],
    }));
    const pruned = pruneSentAttachmentRecords(records);
    expect(pruned).toHaveLength(150);
    expect(pruned[0].requestId).toBe('1');
    expect(pruned[0].attachments[0]).not.toHaveProperty('previewUrl');
    expect(pruned.at(-1)?.attachments[0].previewUrl).toBeDefined();
    expect(pruned.reduce((sum, item) => sum + item.attachments.reduce((total, attachment) => total + (attachment.previewUrl?.length ?? 0), 0), 0)).toBeLessThanOrEqual(2 * 1024 * 1024);
    expect(records[1].attachments[0].previewUrl).toBeDefined();
  });
  it('ignores corrupt records and strips invalid or remote preview URLs', () => {
    const dirty = [null, {}, { ...record(), attachments: null }, {
      ...record(), attachments: [null, {}, { ...record().attachments[0], previewUrl: 'https://example.com/private.png' }],
    }] as unknown as SentAttachmentRecord[];
    expect(pruneSentAttachmentRecords(dirty)).toEqual([record()]);
  });
});

describe('legacy message attachment recovery', () => {
  const imageUrl = 'data:image/png;base64,aGVsbG8=';
  const content = [{ type: 'image', url: imageUrl }, { type: 'text', text: '[附件: notes.txt]\nfile content' }];
  it('recovers native history image and file attachments from that exact message', () => {
    const message = { ...entry('native-user-item'), raw: JSON.stringify({ type: 'userMessage', content }) };
    const result = projectSentAttachments([message], [record()], 'c')[0];
    expect(result.sentAttachments).toEqual([
      { id: 'native-user-item:attachment:0', kind: 'image', name: '图片 1', mimeType: 'image/png', sizeBytes: null, previewUrl: imageUrl },
      { id: 'native-user-item:attachment:1', kind: 'file', name: 'notes.txt', mimeType: 'text/plain', sizeBytes: null, textContent: 'file content' },
    ]);
    expect(result.subtitle).toBe(message.subtitle);
    expect(result.raw).toBe(message.raw);
  });
  it('recovers live legacy request input without requiring a cache record', () => {
    const message = { ...entry(), raw: JSON.stringify({ type: 'codex.local.turn', payload: { input: content } }) };
    expect(projectSentAttachments([message], [], 'c')[0].sentAttachments).toHaveLength(2);
  });
  it('recovers the text payload from Content blocks for preview', () => {
    const block = '[附件: notes.txt]\nMIME: text/plain\nSize: 5 B\nContent:\nhello\nworld';
    const message = { ...entry('with-text'), raw: JSON.stringify({ type: 'userMessage', content: [{ type: 'text', text: block }] }) };
    expect(projectSentAttachments([message], [], 'c')[0].sentAttachments?.[0])
      .toMatchObject({ name: 'notes.txt', textContent: 'hello\nworld' });
  });
  it('does not infer attachments from malformed raw data or ordinary text', () => {
    const rows = [
      { ...entry('bad-json'), raw: '{bad' },
      { ...entry('ordinary'), raw: JSON.stringify({ type: 'userMessage', content: [{ type: 'text', text: 'please read [附件: notes.txt]\ntext' }] }) },
      { ...entry('other-type'), raw: JSON.stringify({ type: 'assistantMessage', content }) },
      { ...entry('remote'), raw: JSON.stringify({ type: 'userMessage', content: [{ type: 'image', url: 'https://example.com/image.png' }] }) },
    ];
    expect(projectSentAttachments(rows, [], 'c').every(item => !item.sentAttachments)).toBe(true);
  });
});

describe('stored receipts', () => {
  const full: SentAttachmentRecord = {
    conversationId: 'c', requestId: 'r1', eventId: 'e1', turnId: 't1', text: 'secret prompt',
    attachments: [{ id: 'a', kind: 'image', name: 'plan.png', mimeType: 'image/png', sizeBytes: 3, previewUrl: 'data:image/png;base64,AAAA', textContent: 'x' }],
  };

  it('keep only which message had attachments', () => {
    const stored = storedSentAttachmentRecords([full]);
    expect(stored).toEqual([{ conversationId: 'c', requestId: 'r1', eventId: 'e1', turnId: 't1' }]);
    expect(JSON.stringify(stored)).not.toMatch(/secret|plan\.png|base64/);
  });

  it('read back as content-less records, flagging older builds that stored content', () => {
    expect(restoreSentAttachmentRecords([full])).toEqual({
      hadContent: true,
      records: [{ conversationId: 'c', requestId: 'r1', eventId: 'e1', turnId: 't1', text: '', attachments: [], restored: true }],
    });
    expect(restoreSentAttachmentRecords(storedSentAttachmentRecords([full])).hadContent).toBe(false);
    expect(restoreSentAttachmentRecords('junk')).toEqual({ records: [], hadContent: false });
  });

  it('a restored record does not blank the row: the summary text stays until history refills it', () => {
    const [restored] = restoreSentAttachmentRecords([full]).records;
    const row = { ...entry('e1'), subtitle: 'secret prompt and file' };
    expect(projectSentAttachments([row], [restored], 'c')[0]).toEqual(row);
  });

  it('rebuild cards from the content a v2 user message carries for retries', () => {
    const attachments = attachmentsFromRequestContent('e1', [
      { type: 'image', data: 'iVBORw0KGgo=', mimeType: 'image/png' },
      { type: 'text', text: '[附件: notes.md]\nhello' },
      { type: 'text', text: '[引用: src/app.ts:3-4]\nContent:\nconst a = 1;' },
      { type: 'file', path: '/up/report.pdf', name: 'report.pdf' },
      { type: 'localImage', path: '/up/shot.png' },
      { type: 'text', text: 'ordinary prompt text' },
    ]);
    expect(attachments).toEqual([
      { id: 'e1:attachment:0', kind: 'image', name: '图片 1', mimeType: 'image/png', sizeBytes: null, previewUrl: 'data:image/png;base64,iVBORw0KGgo=' },
      { id: 'e1:attachment:1', kind: 'file', name: 'notes.md', mimeType: 'text/plain', sizeBytes: null, textContent: 'hello' },
      { id: 'e1:attachment:2', kind: 'file', name: 'src/app.ts:3-4', mimeType: 'text/plain', sizeBytes: null, textContent: 'const a = 1;' },
      { id: 'e1:attachment:3', kind: 'file', name: 'report.pdf', mimeType: 'application/octet-stream', sizeBytes: null },
      { id: 'e1:attachment:4', kind: 'image', name: 'shot.png', mimeType: 'image/*', sizeBytes: null },
    ]);
  });
});
