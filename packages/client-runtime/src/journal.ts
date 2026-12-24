// oxlint-disable effecttsgo/global-date -- journal days are local calendar days, which only Date reads.
import type {
  JournalEntry,
  JournalEntryKind,
  JournalEntryStatus,
} from "@t3tools/contracts/journal";
import { msg } from "gt-i18n";

export const JOURNAL_KINDS = [
  "task",
  "event",
  "note",
] as const satisfies readonly JournalEntryKind[];
export const JOURNAL_STATUSES = [
  "open",
  "done",
  "canceled",
] as const satisfies readonly JournalEntryStatus[];

export const JOURNAL_KIND_LABELS = {
  task: msg({ context: "daily log entry kind" })`Task`,
  event: msg({ context: "daily log entry kind" })`Event`,
  note: msg({ context: "daily log entry kind" })`Note`,
};

export const JOURNAL_STATUS_LABELS = {
  open: msg({ context: "daily log entry status" })`Open`,
  done: msg({ context: "daily log entry status" })`Done`,
  canceled: msg({ context: "daily log entry status" })`Canceled`,
};

const JOURNAL_DAY_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;

/** The local calendar day of `date`, as YYYY-MM-DD. */
export function journalDayOf(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The local calendar day at a `minuteTick` reading, which is UTC to the minute with no zone. */
export function journalDayAtMinute(utcMinute: string): string {
  return journalDayOf(new Date(`${utcMinute}Z`));
}

/** Noon on a day, so daylight-saving shifts never land it on a neighbouring day. */
export function journalDayDate(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(year ?? 1970, (month ?? 1) - 1, date ?? 1, 12);
}

/** A real calendar day: rejects shapes like 2026-02-31 that the pattern alone lets through. */
export function isJournalDay(value: unknown): value is string {
  return typeof value === "string" && JOURNAL_DAY_PATTERN.test(value)
    ? journalDayOf(journalDayDate(value)) === value
    : false;
}

export function shiftJournalDay(day: string, days: number): string {
  const date = journalDayDate(day);
  date.setDate(date.getDate() + days);
  return journalDayOf(date);
}

export function journalEntryBullet(entry: Pick<JournalEntry, "kind" | "status">): string {
  if (entry.status === "done") return "×";
  return entry.kind === "task" ? "•" : entry.kind === "event" ? "○" : "–";
}

/** The ids with `id` swapped one place up or down, or null when it is already at that end. */
export function moveJournalEntryId<Id>(
  ids: readonly Id[],
  id: Id,
  direction: -1 | 1,
): readonly Id[] | null {
  const from = ids.indexOf(id);
  const to = from + direction;
  if (from < 0 || to < 0 || to >= ids.length) return null;
  const next = [...ids];
  next[from] = next[to] as Id;
  next[to] = id;
  return next;
}

/** Entries in the order of `ids`; entries `ids` does not name keep their place after them. */
export function orderJournalEntries<Entry extends { readonly id: Id }, Id>(
  entries: readonly Entry[],
  ids: readonly Id[],
): readonly Entry[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const ordered = ids.flatMap((id) => {
    const entry = byId.get(id);
    return entry === undefined ? [] : [entry];
  });
  const named = new Set(ids);
  return [...ordered, ...entries.filter((entry) => !named.has(entry.id))];
}

/** The environment whose log to show: `preferred` while connected, else the first connected one. */
export function journalEnvironmentId<Id>(
  preferred: Id | null,
  connected: readonly Id[],
): Id | null {
  return preferred !== null && connected.includes(preferred) ? preferred : (connected[0] ?? null);
}
