type EventDates = {
  all_day: boolean;
  start_date: string;
  end_date: string;
  start_day?: string | null;
  end_day?: string | null;
};

export function eventFormDates(event: EventDates) {
  const start = new Date(event.start_date);
  const end = new Date(event.end_date);
  if (!event.all_day) return { startDate: start, startTime: start, endDate: end, endTime: end };

  const startDate = new Date((event.start_day ?? start.toISOString().slice(0, 10)) + 'T12:00:00');
  const endDate = new Date((event.end_day ?? end.toISOString().slice(0, 10)) + 'T12:00:00');
  // Older local events stored 23:59:59 on the included last day. Google and
  // current local events use the following midnight as their exclusive end.
  if ((event.end_day || end.getTime() % 86_400_000 === 0) && endDate > startDate) {
    endDate.setDate(endDate.getDate() - 1);
  }
  return { startDate, endDate, startTime: null, endTime: null };
}

function withLocalTime(day: Date, time: Date | null, hour: number, minute: number) {
  const h = time?.getHours() ?? hour;
  const m = time?.getMinutes() ?? minute;
  // Preserve an existing instant, including which side of a DST fold it was on.
  if (time && time.getFullYear() === day.getFullYear() && time.getMonth() === day.getMonth()
      && time.getDate() === day.getDate()) return time;
  const instant = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
  if (instant.getHours() !== h || instant.getMinutes() !== m) throw new Error('Choose a valid local time.');
  return instant;
}

export function eventInterval(startDay: Date, startTime: Date | null, endDay: Date | null, endTime: Date | null, allDay: boolean) {
  const last = endDay ?? startDay;
  const start = allDay
    ? new Date(Date.UTC(startDay.getFullYear(), startDay.getMonth(), startDay.getDate()))
    : withLocalTime(startDay, startTime, 0, 0);
  const end = allDay
    ? new Date(Date.UTC(last.getFullYear(), last.getMonth(), last.getDate() + 1))
    : withLocalTime(last, endTime, 23, 59);
  if (end <= start) throw new Error('The end of the event must be after its start.');
  return { start_date: start.toISOString(), end_date: end.toISOString() };
}
