import { expect, it } from 'vitest';
import { planWeek } from '@/components/application/scheduled-runs/scheduled-runs';
import {
  ARRANGE_LEAD_MS,
  arrangeEntries,
  arrangeRunTasks,
  arrangeSlotInstant,
  arrangeSlotOf,
  arrangeWeek,
  type ArrangeEntry,
} from '../../src/renderer/session/arrange';
import type { ConversationRecord } from '../../src/renderer/session/helpers';
import type { KanbanTask } from '../../src/renderer/session/kanbanTasks';

const SHANGHAI = { name: 'Asia/Shanghai', offsetMinutes: 480 };
// Tuesday 2026-10-20, 10:00 in Shanghai.
const NOW = Date.parse('2026-10-20T10:00:00+08:00');

const task = (id: string, extra: Partial<KanbanTask> = {}): KanbanTask => ({
  id, workspaceId: 'ws', title: id, status: 'planned', createdAt: 1, updatedAt: 1, ...extra,
});
const conversation = (id: string, extra: Partial<ConversationRecord> = {}) => ({
  id, workspaceId: 'ws', title: id, sessionId: '', threadId: '', createdAt: 1, updatedAt: 1, ...extra,
}) as ConversationRecord;

it('lays out the seven days from today in the backend zone', () => {
  const week = arrangeWeek(SHANGHAI, 'en-US', NOW);
  expect(week.days.map((day) => `${day.name} ${day.date}`)).toEqual(['Tue 20', 'Wed 21', 'Thu 22', 'Fri 23', 'Sat 24', 'Sun 25', 'Mon 26']);
  expect(week.sessions).toEqual(['07:00', '12:00', '17:00', '22:00']);
  // 10:00 is in the 07:00 session.
  expect(week.now).toEqual({ day: 0, session: 0 });
  // Late at night in UTC is already the next morning in Shanghai.
  expect(arrangeWeek(SHANGHAI, 'en-US', Date.parse('2026-10-20T23:30:00Z')).days[0].date).toBe(21);
});

it('puts an instant in the session it falls in, or none outside the week', () => {
  const week = arrangeWeek(SHANGHAI, 'en-US', NOW);
  expect(arrangeSlotOf(week, '2026-10-21T12:00:00+08:00')).toEqual({ day: 1, session: 1 });
  expect(arrangeSlotOf(week, '2026-10-21T16:59:00+08:00')).toEqual({ day: 1, session: 1 });
  expect(arrangeSlotOf(week, '2026-10-21T23:10:00+08:00')).toEqual({ day: 1, session: 3 });
  // Before the first session start: the day's first session.
  expect(arrangeSlotOf(week, '2026-10-22T03:00:00+08:00')).toEqual({ day: 2, session: 0 });
  expect(arrangeSlotOf(week, '2026-10-27T08:00:00+08:00')).toBeNull();
  expect(arrangeSlotOf(week, '2026-10-19T12:00:00+08:00')).toBeNull();
});

it('sends at the session start, or shortly from now in the running session', () => {
  const week = arrangeWeek(SHANGHAI, 'en-US', NOW);
  expect(arrangeSlotInstant(week, { day: 1, session: 1 }, NOW)).toBe(new Date('2026-10-21T12:00:00+08:00').toISOString());
  expect(arrangeSlotInstant(week, { day: 0, session: 0 }, NOW)).toBe(new Date(NOW + ARRANGE_LEAD_MS).toISOString());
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

it('books scheduled entries in the week, pins legacy ones and leaves interrupted ones out', () => {
  const week = arrangeWeek(SHANGHAI, 'en-US', NOW);
  const entries: { waiting: ArrangeEntry[]; scheduled: ArrangeEntry[] } = {
    waiting: [{ id: 'task:a', kind: 'task', title: 'a', workspaceId: 'ws' }],
    scheduled: [
      { id: 'conv:b', kind: 'conversation', title: 'b', workspaceId: 'ws', at: '2026-10-21T04:00:00.000Z' },
      { id: 'legacy:c', kind: 'legacy', title: 'c', workspaceId: 'ws', at: '2026-10-22T09:00:00.000Z' },
      { id: 'conv:d', kind: 'conversation', title: 'd', workspaceId: 'ws', at: '2026-10-21T04:00:00.000Z', interrupted: true },
      { id: 'conv:e', kind: 'conversation', title: 'e', workspaceId: 'ws', at: '2026-11-30T04:00:00.000Z' },
    ],
  };
  const tasks = arrangeRunTasks(entries, week, () => 50, () => ({ detail: 'ws' }));
  expect(tasks).toEqual([
    { id: 'conv:b', title: 'b', usage: 50, detail: 'ws', at: { day: 1, session: 1 } },
    { id: 'legacy:c', title: 'c', usage: 50, detail: 'ws', at: { day: 2, session: 2 }, locked: true },
    { id: 'task:a', title: 'a', usage: 50, detail: 'ws' },
  ]);
  // The summary counts: the waiting task fits from the running session on.
  const plan = planWeek(tasks, 7, 4, week.now);
  expect(plan.placed).toHaveLength(1);
  expect(plan.unplaced).toHaveLength(0);
});
