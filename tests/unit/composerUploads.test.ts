import { afterEach, describe, expect, it, vi } from 'vitest';
import { attachmentToken, composerTokensInText, expandTextCapsules, inferMimeType, liveComposerAttachments, type ComposerAttachmentDraft } from '../../src/renderer/session/helpers';
import { createComposerImagePreview, inlineAttachmentContent, MAX_COMPOSER_IMAGE_BYTES, MAX_COMPOSER_TEXT_BYTES } from '../../src/renderer/components/chat/ChatTimelineParts';
import { buildConversationMentionAttachment, buildTerminalMentionAttachment } from '../../src/renderer/components/chat/buildChatComposerProps';
import { readTerminalBufferText } from '../../src/renderer/components/terminalView';
import { prepareSentAttachments } from '../../src/renderer/session/sentAttachments';
import { uploadPromptFile } from '../../src/renderer/session/promptUploads';
import { promptContentFromAttachments } from '@todex/protocol/conversationCommands';
import { PROMPT_UPLOAD_CHUNK_BYTES } from '@todex/protocol/promptUploads';
import type { V2ApiClient } from '@todex/protocol/v2';

function attachment(partial: Partial<ComposerAttachmentDraft>): ComposerAttachmentDraft {
  return { id: 'a', kind: 'file', name: 'a.txt', mimeType: 'text/plain', sizeBytes: 1, dataUrl: '', source: 'clipboard', ...partial };
}

describe('pasted-text capsules', () => {
  const capsule = attachment({ id: 't1', kind: 'text', name: '粘贴的文本', textContent: 'line one\nline two' });
  const file = attachment({ id: 'f1', name: 'report.pdf', mimeType: 'application/pdf', uploadedPath: '/tmp/todex/file/u1/report.pdf' });

  it('are a capsule token of their own kind', () => {
    expect(attachmentToken(capsule)).toBe('[文本:粘贴的文本]');
    expect(composerTokensInText('see [文本:粘贴的文本] now')).toEqual([{ kind: 'text', name: '粘贴的文本', token: '[文本:粘贴的文本]', start: 4 }]);
    expect(liveComposerAttachments('see [文本:粘贴的文本]', [capsule, file])).toEqual([capsule]);
  });

  it('go back into the message where they sit, leaving other attachments', () => {
    const draft = `before ${attachmentToken(capsule)} after ${attachmentToken(file)}`;
    expect(expandTextCapsules(draft, [capsule, file])).toEqual({
      text: 'before line one\nline two after [文件:report.pdf]',
      attachments: [file],
    });
    // A token without its attachment stays as typed.
    expect(expandTextCapsules('[文本:别的]', [capsule]).text).toBe('[文本:别的]');
  });

  it('are sent as file receipts if one ever reaches the receipt list', async () => {
    const [receipt] = await prepareSentAttachments([capsule]);
    expect(receipt).toMatchObject({ kind: 'file', name: '粘贴的文本', textContent: 'line one\nline two' });
  });
});

describe('uploadPromptFile', () => {
  it('stops sending chunks once the conversation is gone', async () => {
    const sent: Array<{ offset: number; conversationId?: string }> = [];
    let wanted = true;
    const api = {
      uploadPromptChunk: async (name: string, offset: number, bytes: Uint8Array, uploadId?: string, _timeout?: number, conversationId?: string) => {
        sent.push({ offset, conversationId });
        // The conversation is deleted while the first chunk is in flight.
        wanted = false;
        return { uploadId: uploadId ?? 'u1', path: `/private/${name}`, name, mimeType: 'text/plain', sizeBytes: offset + bytes.length };
      },
    } as unknown as V2ApiClient;
    const blob = new Blob([new Uint8Array(PROMPT_UPLOAD_CHUNK_BYTES + 10)]);
    await expect(uploadPromptFile(api, 'big.bin', blob, 'conv-private', () => wanted)).rejects.toThrow();
    expect(sent).toEqual([{ offset: 0, conversationId: 'conv-private' }]);
  });

  it('does not start for a conversation that is already gone', async () => {
    const api = { uploadPromptChunk: async () => { throw new Error('must not upload'); } } as unknown as V2ApiClient;
    await expect(uploadPromptFile(api, 'a.txt', new Blob(['hi']), 'conv-private', () => false)).rejects.toThrow(/deleted|删除|削除|삭제/);
  });
});

describe('large and extra-format image previews', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('infers additional browser-renderable image extensions', () => {
    expect(inferMimeType('photo.AVIF')).toBe('image/avif');
    expect(inferMimeType('scan.bmp')).toBe('image/bmp');
    expect(inferMimeType('favicon.ico')).toBe('image/x-icon');
  });

  it('downscales oversized images via object URL and always revokes the URL', async () => {
    const createObjectURL = vi.fn(() => 'blob:mock-large-image');
    const revokeObjectURL = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockImplementation(createObjectURL);
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeObjectURL);

    class FakeImage {
      naturalWidth = 4000;
      naturalHeight = 3000;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    vi.stubGlobal('Image', FakeImage);

    const drawSizes: Array<[number, number]> = [];
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({
        clearRect: vi.fn(),
        drawImage: (_img: unknown, _x: number, _y: number, w: number, h: number) => { drawSizes.push([w, h]); },
      }),
      toDataURL: () => (fakeCanvas.width > 1200
        ? `data:image/webp;base64,${'A'.repeat(600 * 1024)}`
        : 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4'),
    };
    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => (
      tag === 'canvas' ? fakeCanvas as unknown as HTMLCanvasElement : origCreateElement(tag)
    )) as typeof document.createElement);

    const preview = await createComposerImagePreview(new Blob(['fake'], { type: 'image/png' }));
    expect(preview).toBe('data:image/webp;base64,UklGRh4AAABXRUJQVlA4');
    expect(drawSizes).toEqual([[1600, 1200], [1200, 900]]);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-large-image');
  });

  it('returns undefined and revokes object URL when an image cannot be decoded', async () => {
    const revokeObjectURL = vi.fn();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:broken');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revokeObjectURL);

    class BrokenImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal('Image', BrokenImage);

    const preview = await createComposerImagePreview(new Blob(['bad'], { type: 'image/heic' }));
    expect(preview).toBeUndefined();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:broken');
  });

  it('never leaks previewUrl as an inline payload for oversized images without upload', async () => {
    const largeImage = attachment({
      id: 'img-big',
      kind: 'image',
      name: 'image.png',
      mimeType: 'image/png',
      sizeBytes: MAX_COMPOSER_IMAGE_BYTES + 1024,
      dataUrl: '',
      previewUrl: 'data:image/webp;base64,UklGRh4AAABXRUJQVlA4',
    });
    const oversizedBlob = new Blob([new Uint8Array(MAX_COMPOSER_IMAGE_BYTES + 1024)], { type: 'image/png' });
    expect(await inlineAttachmentContent(largeImage, oversizedBlob)).toBeNull();
    expect(() => promptContentFromAttachments([largeImage])).toThrow();
    expect(promptContentFromAttachments([{ ...largeImage, uploadedPath: '/tmp/todex/file/u1/image.png' }])).toEqual([
      { type: 'localImage', path: '/tmp/todex/file/u1/image.png' },
    ]);
  });
});

describe('@chat conversation mention attachments', () => {
  it('starts in uploading state, keeps preview text when small, and sends as a file once uploaded', async () => {
    const markdown = '# Demo\n\n## Assistant\n\nFinal report.';
    const { attachment: draft, blob } = buildConversationMentionAttachment('调用ida pro mcp来分析Co', markdown, [], '');
    expect(draft).toMatchObject({
      kind: 'file',
      name: '调用ida pro mcp来分析Co.md',
      mimeType: 'text/markdown',
      sizeBytes: blob.size,
      textContent: markdown,
      uploadState: 'uploading',
    });
    expect(await blob.text()).toBe(markdown);
    expect(promptContentFromAttachments([{ ...draft, uploadState: undefined, uploadedPath: '/tmp/todex/file/u1/调用ida pro mcp来分析Co.md' }])).toEqual([
      { type: 'file', path: '/tmp/todex/file/u1/调用ida pro mcp来分析Co.md', name: '调用ida pro mcp来分析Co.md' },
    ]);
  });

  it('omits inline textContent for transcripts larger than MAX_COMPOSER_TEXT_BYTES while preserving the full blob', async () => {
    const markdown = `${'a'.repeat(MAX_COMPOSER_TEXT_BYTES)}\n## Final report\nComplete body`;
    const { attachment: draft, blob } = buildConversationMentionAttachment('Long analysis', markdown, [], '');
    expect(draft.uploadState).toBe('uploading');
    expect(draft.textContent).toBeUndefined();
    expect(draft.sizeBytes).toBe(blob.size);
    expect(blob.size).toBeGreaterThan(MAX_COMPOSER_TEXT_BYTES);
    expect(await blob.text()).toBe(markdown);
    // Legacy backends without /v2/uploads refuse inlining an oversized transcript rather than truncating it.
    expect(await inlineAttachmentContent(draft, blob)).toBeNull();
  });

  it('falls back to inline content on legacy backends when within MAX_COMPOSER_TEXT_BYTES', async () => {
    const markdown = '# Short\n\nBody';
    const { attachment: draft, blob } = buildConversationMentionAttachment('Short', markdown, [], '');
    expect(await inlineAttachmentContent(draft, blob)).toEqual({ textContent: markdown });
  });
});

describe('@terminal sidebar mention attachments', () => {
  it('sanitizes titles, deduplicates repeated triggers, and uploads as a Markdown file', async () => {
    const firstMd = '# 终端 1\n\n```text\n$ pnpm test\nPASS\n```\n';
    const first = buildTerminalMentionAttachment('终端 1 / web:dev', firstMd, [], '');
    expect(first.attachment).toMatchObject({
      kind: 'file',
      name: '终端 1 - web-dev.md',
      mimeType: 'text/markdown',
      sizeBytes: first.blob.size,
      textContent: firstMd,
      uploadState: 'uploading',
    });
    expect(await first.blob.text()).toBe(firstMd);

    const secondMd = '# 终端 1\n\n```text\n$ pnpm test\nFAIL\n```\n';
    const second = buildTerminalMentionAttachment(
      '终端 1 / web:dev',
      secondMd,
      [first.attachment],
      `看下 ${attachmentToken(first.attachment)}`,
    );
    expect(second.attachment.name).toBe('终端 1 - web-dev 2.md');
    expect(await second.blob.text()).toBe(secondMd);
    expect(promptContentFromAttachments([{
      ...second.attachment,
      uploadState: undefined,
      uploadedPath: '/tmp/todex/file/u2/终端 1 - web-dev 2.md',
    }])).toEqual([
      { type: 'file', path: '/tmp/todex/file/u2/终端 1 - web-dev 2.md', name: '终端 1 - web-dev 2.md' },
    ]);
  });

  it('omits inline textContent for oversized terminal snapshots while keeping the full blob', async () => {
    const markdown = `# Terminal 1\n\n\`\`\`text\n${'x'.repeat(MAX_COMPOSER_TEXT_BYTES + 32)}\n\`\`\`\n`;
    const { attachment: draft, blob } = buildTerminalMentionAttachment('Terminal 1', markdown, [], '');
    expect(draft.textContent).toBeUndefined();
    expect(draft.sizeBytes).toBe(blob.size);
    expect(await blob.text()).toBe(markdown);
  });

  it('reads logical wrapped lines from an xterm buffer and trims trailing empty rows', () => {
    const rows = [
      { isWrapped: false, text: '$ echo hello   ' },
      { isWrapped: false, text: 'wrapped line ' },
      { isWrapped: true, text: 'continues here   ' },
      { isWrapped: false, text: '' },
      { isWrapped: false, text: 'after blank' },
      { isWrapped: false, text: '   ' },
      { isWrapped: false, text: '' },
    ];
    const fakeTerminal = {
      buffer: {
        active: {
          length: rows.length,
          getLine: (index: number) => ({
            isWrapped: rows[index].isWrapped,
            translateToString: (trimRight?: boolean) => (trimRight ? rows[index].text.replace(/[ \t]+$/, '') : rows[index].text),
          }),
        },
      },
    };
    expect(readTerminalBufferText(fakeTerminal as unknown as Parameters<typeof readTerminalBufferText>[0])).toBe(
      '$ echo hello\nwrapped line continues here\n\nafter blank',
    );
  });
});
