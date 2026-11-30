import assert from 'node:assert/strict';
import test from 'node:test';
import { parseTaskDay, taskDeadline, toDateString } from '../src/utils/task-date.ts';

test('Bogotá keeps the due date through an edit and honors the local deadline', () => {
  process.env.TZ = 'America/Bogota';
  assert.equal(toDateString(parseTaskDay('2026-11-30')), '2026-11-30');
  assert.equal(taskDeadline('2026-11-30', '14:30:00').toISOString(), '2026-11-30T19:30:00.000Z');
  assert.equal(taskDeadline('2026-11-30').getHours(), 23);
});
