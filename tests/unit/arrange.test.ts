import { expect, it } from 'vitest';
import { layoutDay, snapMinutes } from '@/components/application/schedule-week/schedule-week-layout';
import {
  arrangeAuto,
  arrangeEntries,
  arrangeInstant,
  arrangeMinutesOf,
  arrangeWeek,
  formatArrangeDuration,
} from '../../src/renderer/session/arrange';
import type { ConversationRecord } from '../../src/renderer/session/helpers';
import type { KanbanTask } from '../../src/renderer/session/kanbanTasks';

const SHANGHAI = { name: 'Asia/Shanghai', offsetMinutes: 480 };
// Tuesday 2026-10-20, 10:00 in Shanghai.
const NOW = Date.parse('2026-10-20T10:00:00+08:00');

const at = (day: number, hour: number) => day * 1440 + hour * 60;

const task = (id: string, extra: Partial<KanbanTask> = {}): KanbanTask => ({
  id, workspaceId: 'ws', title: id, status: 'planned', createdAt: 1, updatedAt: 1, ...extra,
});
const conversation = (id: string, extra: Partial<ConversationRecord> = {}) => ({
  id, workspaceId: 'ws', title: id, sessionId: '', threadId: '', createdAt: 1, updatedAt: 1, ...extra,
}) as ConversationRecord;

it('lays out the seven days from today in the backend zone', () => {
  const week = arrangeWeek(SHANGHAI, 'en-US', NOW);
  expect(week.days.map((day) => `${day.name} ${day.date}`)).toEqual(['Tue 20', 'Wed 21', 'Thu 22', 'Fri 23', 'Sat 24', 'Sun 25', 'Mon 26']);
  expect(week.now).toBe(at(0, 10));
  // Late at night in UTC is already the next morning in Shanghai.
  expect(arrangeWeek(SHANGHAI, 'en-US', Date.parse('2026-10-20T23:30:00Z')).days[0].date).toBe(21);
});

it('opens the next half hour that is far enough away', () => {
  const earliest = (time: string) => arrangeWeek(SHANGHAI, 'en-US', Date.parse(`2026-10-20T${time}+08:00`)).earliest;
  expect(earliest('10:00:00')).toBe(at(0, 10.5));
  expect(earliest('10:27:00')).toBe(at(0, 10.5));
  expect(earliest('10:29:00')).toBe(at(0, 11));
  // Late in the evening it is tomorrow's midnight.
  expect(earliest('23:45:00')).toBe(at(1, 0));
});

it('keeps the exact minute of an instant, and none outside the week', () => {
  const week = arrangeWeek(SHANGHAI, 'en-US', NOW);
  expect(arrangeMinutesOf(week, '2026-10-21T14:10:00+08:00')).toBe(at(1, 14) + 10);
  expect(arrangeMinutesOf(week, '2026-10-26T23:59:00+08:00')).toBe(at(7, 0) - 1);
  expect(arrangeMinutesOf(week, '2026-10-27T00:00:00+08:00')).toBeNull();
  expect(arrangeMinutesOf(week, '2026-10-19T12:00:00+08:00')).toBeNull();
  expect(arrangeInstant(week, at(1, 14.5))).toBe(new Date('2026-10-21T14:30:00+08:00').toISOString());
});

it('snaps to the nearest half hour within the days', () => {
  expect(snapMinutes(at(1, 14) + 14, 7)).toBe(at(1, 14));
  expect(snapMinutes(at(1, 14) + 16, 7)).toBe(at(1, 14.5));
  expect(snapMinutes(-20, 7)).toBe(0);
  expect(snapMinutes(at(7, 0), 7)).toBe(at(6, 23.5));
});

it('puts tasks at the same time side by side and the rest behind "+N"', () => {
  const item = (id: string, start: number, duration = 15) => ({ id, at: start, duration });
  const show = (blocks: ReturnType<typeof layoutDay>) => blocks.map((block) => [block.items.map(({ id }) => id).join(), block.lane, block.lanes]);
  expect(show(layoutDay([item('a', at(1, 9)), item('b', at(1, 9)), item('c', at(1, 9.5)), item('other-day', at(2, 9))], 1)))
    .toEqual([['a', 0, 2], ['b', 1, 2], ['c', 0, 1]]);
  // 09:10 for 15 minutes is drawn half an hour tall, so it meets 09:30.
  expect(show(layoutDay([item('a', at(1, 9) + 10), item('b', at(1, 9.5))], 1))).toEqual([['a', 0, 2], ['b', 1, 2]]);
  const five = ['a', 'b', 'c', 'd', 'e'].map((id) => item(id, at(1, 9)));
  expect(show(layoutDay(five, 1))).toEqual([['a', 0, 3], ['b', 1, 3], ['c,d,e', 2, 3]]);
  // Picked from "+N", `e` changes places with the first card.
  expect(show(layoutDay(five, 1, 'e'))).toEqual([['b', 1, 3], ['a,c,d', 2, 3], ['e', 0, 3]].sort((x, y) => five.findIndex(({ id }) => id === String(x[0])[0]) - five.findIndex(({ id }) => id === String(y[0])[0])));
  // A start just before midnight still gets a whole card inside its day.
  expect(layoutDay([item('late', at(1, 24) - 5, 120)], 1)[0]).toMatchObject({ top: 1410, bottom: 1440 });
});

it('lets Auto place tasks one after another in the free half hours of the day', () => {
  const tasks = [{ id: 'a', duration: 15 }, { id: 'long', duration: 120 }, { id: 'b', duration: 15 }];
  const placed = arrangeAuto(tasks, [{ at: at(0, 10) + 40, duration: 15 }], at(0, 10));
  // 10:30 is taken from 10:40 on.
  expect([...placed]).toEqual([['a', at(0, 10)], ['long', at(0, 11)], ['b', at(0, 13)]]);
  // Nothing at night: what would run past midnight waits for 07:00.
  expect([...arrangeAuto([tasks[1]], [], at(0, 22.5))]).toEqual([['long', at(1, 7)]]);
  // A full week leaves the task out.
  expect(arrangeAuto(tasks, [{ at: 0, duration: at(7, 0) }], 0).size).toBe(0);
});

it('names durations in the locale', () => {
  expect([15, 60, 120].map((minutes) => formatArrangeDuration(minutes, 'en-US'))).toEqual(['15 min', '1 hr', '2 hr']);
});

it('waits planned tasks that can start a conversation and lists every schedule in view', () => {
  const tasks = [
    task('waiting', { sortOrder: 1 }),
    task('first', { sortOrder: 0 }),
    task('done', { status: 'done' }),
    task('linked', { conversationIds: ['c-linked'] }),
    task('parent'),
    task('child', { parentId: 'parent' }),
    task('other-backend', { backendConnectionId: 'b2' }),
    task('legacy', { schedule: { id: 's', at: '2026-10-22T09:30', action: 'start', text: 'go', status: 'pending' } }),
  ];
  const conversations = [
    conversation('c-linked', { schedule: { at: '2026-10-21T12:00:00.000Z' }, provider: 'codex' }),
    conversation('c-free', { schedule: { at: '2026-10-20T20:00:00.000Z', interrupted: true } }),
    conversation('c-idle'),
    conversation('c-private', { schedule: { at: '2026-10-21T12:00:00.000Z' }, ephemeral: true }),
  ];
  const { waiting, scheduled } = arrangeEntries({
    tasks,
    conversations,
    taskInView: (item) => !item.backendConnectionId,
    conversationInView: (item) => !item.ephemeral,
    zone: SHANGHAI,
  });
  expect(waiting.map((entry) => entry.id)).toEqual(['task:first', 'task:waiting', 'task:child']);
  expect(scheduled.map((entry) => [entry.id, entry.title, entry.at])).toEqual([
    ['conv:c-free', 'c-free', '2026-10-20T20:00:00.000Z'],
    ['legacy:legacy', 'legacy', '2026-10-22T01:30:00.000Z'],
    ['conv:c-linked', 'linked', '2026-10-21T12:00:00.000Z'],
  ].sort((a, b) => Date.parse(a[2]) - Date.parse(b[2])));
});

it('keeps planned tasks holding unstarted local drafts in waiting and surfaces defaultProvider', () => {
  const tasks = [
    task('plain-task', { sortOrder: 0 }),
    task('draft-task', { sortOrder: 1, conversationIds: ['c-draft'] }),
    task('started-task', { sortOrder: 2, conversationIds: ['c-started'] }),
    task('materialized-task', { sortOrder: 3, conversationIds: ['c-v2'] }),
  ];
  const conversations = [
    conversation('c-draft', { provider: 'claude-code' }),
    conversation('c-started', { provider: 'codex' }),
    conversation('c-v2', { provider: 'codex', v2ConversationId: 'v2-1' }),
  ];
  const { waiting } = arrangeEntries({
    tasks,
    conversations,
    taskInView: () => true,
    conversationInView: (item) => !item.ephemeral,
    zone: SHANGHAI,
    defaultProvider: 'codex',
    hasConversationHistory: (id) => id === 'c-started',
  });
  expect(waiting.map((entry) => ({
    id: entry.id,
    provider: entry.provider,
    isDraft: Boolean(entry.isDraft),
    convId: entry.conversation?.id,
  }))).toEqual([
    { id: 'task:plain-task', provider: 'codex', isDraft: false, convId: undefined },
    { id: 'task:draft-task', provider: 'claude-code', isDraft: true, convId: 'c-draft' },
  ]);
});
