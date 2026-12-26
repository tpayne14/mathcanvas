/** Dates of a report: any range, this quarter and this school year. All are calendar dates, "YYYY-MM-DD". */
import type { DateRange } from "./types";

const DAY = 86_400_000;
const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** Days since 1970, or NaN for anything that isn't a real date. */
export function dayNumber(iso: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return NaN;
  const time = Date.parse(`${iso}T00:00:00Z`);
  return Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== iso ? NaN : time / DAY;
}

export function fromDayNumber(day: number): string {
  return new Date(day * DAY).toISOString().slice(0, 10);
}

/** "October 2, 2026". Text that isn't a date comes back as it was. */
export function formatDate(iso: string): string {
  if (Number.isNaN(dayNumber(iso))) return iso;
  return `${MONTHS[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8))}, ${iso.slice(0, 4)}`;
}

/** "Oct 2", with the year when asked: for a graph's axis. */
export function shortDate(iso: string, year = false): string {
  const month = MONTHS[Number(iso.slice(5, 7)) - 1]?.slice(0, 3);
  return `${month} ${Number(iso.slice(8))}${year ? `, ${iso.slice(0, 4)}` : ""}`;
}

export function formatRange({ from, to }: DateRange): string {
  return `${formatDate(from)} to ${formatDate(to)}`;
}

export function isRange({ from, to }: DateRange): boolean {
  return dayNumber(from) <= dayNumber(to);
}

export function inRange(iso: string, { from, to }: DateRange): boolean {
  const day = dayNumber(iso);
  return day >= dayNumber(from) && day <= dayNumber(to);
}

/** The US school year holding this day: 1 July to 30 June. */
export function schoolYear(today: string): DateRange {
  const year = Number(today.slice(0, 4)) - (Number(today.slice(5, 7)) >= 7 ? 0 : 1);
  return { from: `${year}-07-01`, to: `${year + 1}-06-30` };
}

export interface SchoolDates {
  /** The class's own school year, where it has dates. */
  year?: DateRange;
  /** The class's own quarters, in order, where it has them. */
  quarters?: DateRange[];
}

/** Ends a range at today, when it has started. A report of "this quarter" stops at the day it is made. */
function upTo(range: DateRange, today: string): DateRange {
  return inRange(today, range) ? { from: range.from, to: today } : range;
}

export function thisYear(today: string, dates: SchoolDates = {}): DateRange {
  return upTo(dates.year ?? schoolYear(today), today);
}

/** The year in four equal parts. */
function equalQuarters({ from, to }: DateRange): DateRange[] {
  const first = dayNumber(from);
  const days = dayNumber(to) - first + 1;
  const start = (i: number) => first + Math.round((days * i) / 4);
  return [0, 1, 2, 3].map((i) => ({ from: fromDayNumber(start(i)), to: fromDayNumber(start(i + 1) - 1) }));
}

/** The quarter holding today; between two quarters, or after the last, the latest one that has started. */
export function thisQuarter(today: string, dates: SchoolDates = {}): DateRange {
  const quarters = dates.quarters?.length ? dates.quarters : equalQuarters(dates.year ?? schoolYear(today));
  const started = quarters.filter((q) => dayNumber(q.from) <= dayNumber(today));
  return upTo(started[started.length - 1] ?? quarters[0]!, today);
}
