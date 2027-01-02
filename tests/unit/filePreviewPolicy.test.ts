import { describe, expect, it } from 'vitest';
import {
  classifyFilePreview,
  containsUnsafeBinaryContent,
  fileExtension,
  isSafeSvgDataUrl,
  validatePreviewFile,
} from '../../src/renderer/lib/filePreviewPolicy';

describe('filePreviewPolicy', () => {
  it('extracts lowercase extensions and ignores leading dots on dotfiles', () => {
    expect(fileExtension('/repo/src/App.TSX')).toBe('tsx');
    expect(fileExtension('/repo/.gitignore')).toBe('');
    expect(fileExtension('/repo/.env.local')).toBe('local');
    expect(fileExtension('/repo/Makefile')).toBe('');
  });

  it('routes html/htm/xhtml/svg to browser when supported and blocks them otherwise', () => {
    for (const file of ['/w/index.html', '/w/page.htm', '/w/doc.xhtml', '/w/logo.svg']) {
      const desktop = classifyFilePreview(file, { browserPreviewSupported: true });
      expect(desktop.kind).toBe('browser');
      const web = classifyFilePreview(file, { browserPreviewSupported: false });
      expect(web).toMatchObject({ kind: 'unsupported', reason: 'browser-required' });
    }
  });

  it('allows safe raster images, markdown, code, and well-known extensionless files', () => {
    expect(classifyFilePreview('/w/pic.png')).toEqual({ kind: 'image', mimeType: 'image/png' });
    expect(classifyFilePreview('/w/photo.JPEG')).toEqual({ kind: 'image', mimeType: 'image/jpeg' });
    expect(classifyFilePreview('/w/README.md')).toEqual({ kind: 'markdown' });
    expect(classifyFilePreview('/w/schema.ts')).toEqual({ kind: 'code', language: 'typescript' });
    expect(classifyFilePreview('/w/Dockerfile')).toEqual({ kind: 'code', language: 'dockerfile' });
    expect(classifyFilePreview('/w/.env.production')).toEqual({ kind: 'code', language: 'dotenv' });
    expect(classifyFilePreview('/w/.gitignore')).toEqual({ kind: 'code', language: 'gitignore' });
  });

  it('rejects unsupported, binary, executable, and unknown extensions', () => {
    for (const file of ['/w/doc.pdf', '/w/sheet.xlsx', '/w/app.exe', '/w/pkg.dmg', '/w/mod.wasm', '/w/archive.zip', '/w/movie.mp4', '/w/unknown.xyz', '/w/noext']) {
      expect(classifyFilePreview(file, { browserPreviewSupported: true })).toMatchObject({
        kind: 'unsupported',
        reason: 'incompatible-format',
      });
    }
  });

  it('validates image MIME and base64 payload strictly and blocks SVG/XSS payloads', () => {
    const validPng = 'data:image/png;base64,iVBORw0KGgo=';
    expect(validatePreviewFile({ path: '/w/a.png', mimeType: 'image/png', dataUrl: validPng })).toEqual({
      ok: true,
      kind: 'image',
      mimeType: 'image/png',
      dataUrl: validPng,
    });
    // Mismatched backend MIME claiming SVG for a .png path
    expect(validatePreviewFile({ path: '/w/a.png', mimeType: 'image/svg+xml', dataUrl: validPng })).toMatchObject({
      ok: false,
      reason: 'incompatible-format',
    });
    // Malformed dataUrl with injected characters
    expect(validatePreviewFile({ path: '/w/a.png', mimeType: 'image/png', dataUrl: 'data:image/png;base64,AAAA" onload="alert(1)' })).toMatchObject({
      ok: false,
      reason: 'no-image-data',
    });
    // SVG is never valid inside WorkspaceFilePreview
    expect(validatePreviewFile({ path: '/w/icon.svg', mimeType: 'image/svg+xml', dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+' })).toMatchObject({
      ok: false,
      reason: 'browser-required',
    });
  });

  it('rejects binary payloads disguised with text extensions', () => {
    expect(containsUnsafeBinaryContent('hello\n\tworld')).toBe(false);
    expect(containsUnsafeBinaryContent('hello\u0000world')).toBe(true);
    expect(containsUnsafeBinaryContent('\u0001\u0002\u0003\u0004abc')).toBe(true);
    expect(validatePreviewFile({ path: '/w/disguised.ts', mimeType: 'text/plain', text: 'ELF\u0000binary' })).toMatchObject({
      ok: false,
      reason: 'incompatible-format',
    });
    expect(validatePreviewFile({ path: '/w/disguised.txt', mimeType: 'text/html', text: '<script>alert(1)</script>' })).toMatchObject({
      ok: false,
      reason: 'incompatible-format',
    });
  });

  it('validates strict base64 SVG data URLs for desktop isolated browser view', () => {
    expect(isSafeSvgDataUrl('data:image/svg+xml;base64,PHN2Zy8+')).toBe(true);
    expect(isSafeSvgDataUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe(false);
    expect(isSafeSvgDataUrl('javascript:alert(1)')).toBe(false);
  });
});
