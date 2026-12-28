/** Calendar days are `YYYY-MM-DD` text in the reader's own time zone. */
export function calendarDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function utcTime(day: string): number {
  const [year, month, date] = day.split('-').map(Number);
  return Date.UTC(year ?? 1970, (month ?? 1) - 1, date ?? 1);
}

/** Counted on dates alone, so a daylight-saving change never adds or drops a day. */
export function addCalendarDays(day: string, days: number): string {
  return new Date(utcTime(day) + days * 86_400_000).toISOString().slice(0, 10);
}

/** Days from `from` to `to`; negative when `to` is earlier. */
export function calendarDaysBetween(from: string, to: string): number {
  return Math.round((utcTime(to) - utcTime(from)) / 86_400_000);
}

/** 0 for Monday through 6 for Sunday. */
export function weekdayFromMonday(day: string): number {
  return (new Date(utcTime(day)).getUTCDay() + 6) % 7;
}

export function isCalendarDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = utcTime(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value;
}
