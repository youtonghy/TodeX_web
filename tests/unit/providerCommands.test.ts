import { describe, expect, it } from 'vitest';
import { commandContextKey, findPromptCommand, parseCommandContextKey, piCommandCompatibility, routePiSlashCommand, type ProviderCommandCatalog } from '../../src/renderer/session/providerCommands';
import { commandCatalogCacheKey } from '../../src/renderer/session/companionCatalogCache';

const catalog: ProviderCommandCatalog = { contextKey: 'test', status: 'ready', commands:
  ['compact', 'memory', 'model', 'status', 'review', 'permissions', 'MixedCase'].map(name => ({ name, source: 'extension', description: '', invocation: 'prompt' })) };
describe('Pi command routing', () => {
  it.each(['compact', 'memory', 'model', 'status', 'review', 'permissions'])('routes native /%s before Todex handlers', name => {
    expect(routePiSlashCommand(`/${name} unchanged  args`, catalog)).toEqual({ kind: 'native', input: `/${name} unchanged  args` });
  });
  it('keeps explicit Todex actions available with an empty or failed catalog', () => {
    expect(routePiSlashCommand('/todex compact')).toEqual({ kind: 'todex', command: 'compact', args: '' });
    expect(routePiSlashCommand('/todex commands', { ...catalog, status: 'error' })).toEqual({ kind: 'todex', command: 'commands', args: '' });
    expect(routePiSlashCommand('/todex model', catalog).kind).toBe('blocked');
    // Only compact takes text: the instructions for its summary.
    expect(routePiSlashCommand('/todex compact keep  the API notes')).toEqual({ kind: 'todex', command: 'compact', args: 'keep  the API notes' });
    expect(routePiSlashCommand('/todex retry now').kind).toBe('blocked');
  });
  it('does not invent native commands or reuse Codex actions when discovery is empty or fails', () => {
    expect(routePiSlashCommand('/compact', { ...catalog, commands: [] }).kind).toBe('blocked');
    expect(routePiSlashCommand('/compact', { ...catalog, status: 'error' }).kind).toBe('blocked');
    expect(routePiSlashCommand('/MixedCase', catalog).kind).toBe('native');
    expect(routePiSlashCommand('/mixedcase', catalog).kind).toBe('blocked');
  });
  it('separates backend, workspace, provider, conversation and runtime generations', () => {
    const base = { backend: 'b', workspace: 'w', provider: 'pi', conversationId: 'c', runtimeId: 'r', runtimeStatus: 'ready', nativeSessionId: 's' };
    const keys = Object.keys(base).map(key => commandContextKey({ ...base, [key]: 'other' }));
    expect(new Set([commandContextKey(base), ...keys]).size).toBe(8);
    expect(commandContextKey({ ...base, commandEpoch: 10 })).not.toBe(commandContextKey(base));
  });
  it('round-trips commandEpoch through parseCommandContextKey so cache keys change with commandEpoch', () => {
    const k1 = commandContextKey({ backend: 'b:http://127.0.0.1', workspace: '/ws', provider: 'pi', conversationId: 'c1', runtimeId: 'r1', runtimeStatus: 'ready', commandEpoch: 1 });
    const k2 = commandContextKey({ backend: 'b:http://127.0.0.1', workspace: '/ws', provider: 'pi', conversationId: 'c1', runtimeId: 'r1', runtimeStatus: 'ready', commandEpoch: 2 });
    const p1 = parseCommandContextKey(k1);
    const p2 = parseCommandContextKey(k2);
    expect(p1?.commandEpoch).toBe(1);
    expect(p2?.commandEpoch).toBe(2);
    expect(commandCatalogCacheKey('b', p1!.provider, p1!.workspace, p1!.conversationId || '', p1!.runtimeId || '', p1!.commandEpoch, 'http://127.0.0.1', 'sec'))
      .not.toBe(commandCatalogCacheKey('b', p2!.provider, p2!.workspace, p2!.conversationId || '', p2!.runtimeId || '', p2!.commandEpoch, 'http://127.0.0.1', 'sec'));
  });
  it('only blocks known terminal entry points with verified package identity and version', () => {
    const cache = { name: 'cache', source: 'extension', description: '', invocation: 'prompt', packageName: 'pi-cache-graph', packageVersion: '1.0.2' };
    expect(piCommandCompatibility(cache, 'graph').blocked).toBeTruthy();
    expect(piCommandCompatibility(cache, 'export').blocked).toBeUndefined();
    expect(piCommandCompatibility({ ...cache, name: 'different-command' }, 'graph').blocked).toBeUndefined();
    expect(piCommandCompatibility({ ...cache, packageVersion: '9.0.0' }, 'graph')).toEqual({ label: '兼容性未验证' });
    expect(piCommandCompatibility({ ...cache, packageName: undefined }, 'graph').blocked).toBeUndefined();
    expect(routePiSlashCommand('/cache stats', { ...catalog, commands: [cache] }).kind).toBe('blocked');
  });
});

describe('agent prompt commands', () => {
  const command = (name: string, invocation: string) => ({ name, source: 'builtin', description: '', invocation });
  it('sends ACP agents\' provider-prompt commands as prompts, like Claude and Pi prompt commands', () => {
    const commands = [command('compact', 'provider-prompt'), command('init', 'prompt'), command('model', 'desktop')];
    expect(findPromptCommand(commands, 'compact')?.name).toBe('compact');
    expect(findPromptCommand(commands, 'INIT')?.name).toBe('init');
    expect(findPromptCommand(commands, 'model')).toBeUndefined();
    expect(findPromptCommand(commands, 'goal')).toBeUndefined();
    expect(findPromptCommand(undefined, 'compact')).toBeUndefined();
  });
});
