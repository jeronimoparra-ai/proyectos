// PostgreSQL DATE and TIME are local calendar values, without a time zone.
export function parseTaskDate(value: string | null): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(value + 'T12:00:00');
  return Number.isFinite(date.getTime()) && formatTaskDate(date) === value ? date : null;
}

export function formatTaskDate(date: Date): string {
  return [String(date.getFullYear()).padStart(4, '0'), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function parseTaskTime(value: string | null): Date | null {
  if (value && /^24:00(?::00(?:\.0{1,6})?)?$/.test(value)) return new Date('2000-01-16T00:00:00');
  if (!value || !/^(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,6})?)?$/.test(value)) return null;
  return new Date('2000-01-15T' + value);
}

export function formatTaskTime(date: Date): string {
  return pad(date.getHours()) + ':' + pad(date.getMinutes());
}

export function taskDeadline(day: string, time?: string | null): number | null {
  const date = parseTaskDate(day);
  if (!date) return null;
  if (time) {
    const clock = parseTaskTime(time);
    if (!clock) return null;
    if (time.startsWith('24:')) date.setDate(date.getDate() + 1);
    date.setHours(clock.getHours(), clock.getMinutes(), clock.getSeconds(), clock.getMilliseconds());
  } else {
    // A task with no time remains due throughout the local calendar day.
    date.setHours(24, 0, 0, 0);
  }
  return date.getTime();
}

export function taskCalendarStart(day: string | null, time: string | null): Date | null {
  if (!day) return null;
  // Schedule untimed tasks at the start of their local day.
  const instant = taskDeadline(day, time ?? '00:00');
  return instant === null ? null : new Date(instant);
}
