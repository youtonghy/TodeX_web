import { describe, expect, it } from 'vitest';
import { normalizeCommit, resolveBuildMetadata } from '../../scripts/build-metadata.ts';

describe('build metadata', () => {
  it('shortens long hex SHAs while leaving custom strings intact', () => {
    expect(normalizeCommit('149ad33f00112233445566778899aabbccddeeff')).toBe('149ad33');
    expect(normalizeCommit('  a1b2c3d  ')).toBe('a1b2c3d');
    expect(normalizeCommit('custom-ref')).toBe('custom-ref');
    expect(normalizeCommit('')).toBe('');
  });

  it('prefers TODEX_BUILD_* over GitHub env vars and git', () => {
    const meta = resolveBuildMetadata({
      env: {
        TODEX_BUILD_VERSION: '2.3.4',
        TODEX_BUILD_DATE: '2026-10-20',
        TODEX_BUILD_BRANCH: 'main',
        TODEX_BUILD_COMMIT: 'abcdef1234567890abcdef1234567890abcdef12',
        GITHUB_REF_NAME: 'other',
        GITHUB_SHA: '0000000000000000000000000000000000000000',
      },
      now: new Date('2027-01-02T00:00:00Z'),
      git: () => 'unused',
    });

    expect(meta).toEqual({
      version: '2.3.4',
      date: '2026-10-20',
      branch: 'main',
      commit: 'abcdef1',
    });
  });

  it('falls back cleanly when git metadata is unavailable', () => {
    const meta = resolveBuildMetadata({
      env: {},
      now: new Date('2027-01-02T00:00:00Z'),
      git: () => '',
    });

    expect(meta).toEqual({
      version: 'DEV0.0.0',
      date: '2027-01-02',
      branch: '',
      commit: '',
    });
  });
});
