import * as Schema from "effect/Schema";

import {
  ForwardCompatibleArray,
  IsoDateTime,
  JournalEntryId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

// The Daily Log, ported from Intentional: a bullet journal of tasks, events and notes per local
// calendar day, plus a water count. Entries keep the order the user drags them into.

export const JournalDay = Schema.String.check(
  Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/),
).annotate({ description: "A local calendar day, YYYY-MM-DD." });
export type JournalDay = typeof JournalDay.Type;

export const JournalEntryKind = Schema.Literals(["task", "event", "note"]);
export type JournalEntryKind = typeof JournalEntryKind.Type;

export const JournalEntryStatus = Schema.Literals(["open", "done", "canceled"]);
export type JournalEntryStatus = typeof JournalEntryStatus.Type;

const JournalText = TrimmedNonEmptyString.check(Schema.isMaxLength(5000));
const JournalDescription = Schema.String.check(Schema.isMaxLength(20000));

export const JournalEntry = Schema.Struct({
  id: JournalEntryId,
  day: JournalDay,
  kind: JournalEntryKind,
  text: Schema.String,
  /** Empty when the entry has none. */
  description: Schema.String,
  status: JournalEntryStatus,
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type JournalEntry = typeof JournalEntry.Type;

export const JournalDayView = Schema.Struct({
  day: JournalDay,
  /** In the user's order; entries never reordered follow by creation time. */
  entries: ForwardCompatibleArray(JournalEntry),
  /** Glasses of water logged on this day. */
  water: Schema.Int,
});
export type JournalDayView = typeof JournalDayView.Type;

export const JournalDayInput = Schema.Struct({ day: JournalDay });
export type JournalDayInput = typeof JournalDayInput.Type;

export const JournalEntryCreateInput = Schema.Struct({
  day: JournalDay,
  text: JournalText,
  kind: Schema.optional(JournalEntryKind),
  description: Schema.optional(JournalDescription),
  status: Schema.optional(JournalEntryStatus),
});
export type JournalEntryCreateInput = typeof JournalEntryCreateInput.Type;

export const JournalEntryUpdateInput = Schema.Struct({
  id: JournalEntryId,
  day: Schema.optional(
    JournalDay.annotate({ description: "Moves the entry to another day, at the end of its log." }),
  ),
  text: Schema.optional(JournalText),
  kind: Schema.optional(JournalEntryKind),
  description: Schema.optional(JournalDescription),
  status: Schema.optional(JournalEntryStatus),
});
export type JournalEntryUpdateInput = typeof JournalEntryUpdateInput.Type;

export const JournalEntryDeleteInput = Schema.Struct({ id: JournalEntryId });
export type JournalEntryDeleteInput = typeof JournalEntryDeleteInput.Type;

export const JournalEntryDeleteResult = Schema.Struct({ id: JournalEntryId, day: JournalDay });
export type JournalEntryDeleteResult = typeof JournalEntryDeleteResult.Type;

export const JournalReorderInput = Schema.Struct({
  day: JournalDay,
  ids: Schema.Array(JournalEntryId).check(Schema.isMaxLength(2000)),
});
export type JournalReorderInput = typeof JournalReorderInput.Type;

export const JournalWaterInput = Schema.Struct({
  day: JournalDay,
  delta: Schema.Literals([-1, 1]),
});
export type JournalWaterInput = typeof JournalWaterInput.Type;

export class JournalError extends Schema.TaggedError<JournalError>()("JournalError", {
  message: Schema.String,
  entryId: Schema.optional(JournalEntryId),
  cause: Schema.optional(Schema.Defect()),
}) {}
