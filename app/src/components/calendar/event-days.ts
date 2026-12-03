interface CalendarInterval {
  start_date: string;
  end_date?: string;
  all_day?: boolean;
  start_day?: string | null;
  end_day?: string | null;
}
export function eventOccursOnDay(event: CalendarInterval, day: Date): boolean {
  const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`;
  if (event.all_day) {
    const start = event.start_day ?? event.start_date.slice(0, 10);
    const end = event.end_day ?? event.end_date?.slice(0, 10);
    if (!end || end <= start) return key === start;
    const legacyInclusiveEnd = !event.end_day && event.end_date && new Date(event.end_date).getTime() % 86_400_000 !== 0;
    return start <= key && (legacyInclusiveEnd ? key <= end : key < end);
  }
  const start = new Date(event.start_date);
  const end = new Date(event.end_date ?? event.start_date);
  const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate());
  const dayEnd = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  return start < dayEnd && (end > dayStart || start.getTime() === dayStart.getTime());
}

export function shiftCalendarMonth(date: Date, offset: number): Date {
  const lastDay = new Date(date.getFullYear(), date.getMonth() + offset + 1, 0);
  const result = new Date(date);
  result.setMonth(date.getMonth() + offset, Math.min(date.getDate(), lastDay.getDate()));
  return result;
}
