import * as Schema from "effect/Schema";

import {
  ForwardCompatibleArray,
  IsoDateTime,
  LifeItemId,
  TrimmedNonEmptyString,
} from "./baseSchemas.ts";

// Life items are the user's own commitments outside code: reminders, chores, bills, things they
// wait on. The server's table is the source of truth; a Temporal workflow per item only keeps time.

export const LifeItemStatus = Schema.Literals(["open", "due", "done", "archived"]);
export type LifeItemStatus = typeof LifeItemStatus.Type;

export const LifeItemRepeat = Schema.Struct({
  every: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 365 })),
  unit: Schema.Literals(["day", "week", "month"]),
}).annotate({
  description: "Completing a repeating item moves its due time forward instead of closing it.",
});
export type LifeItemRepeat = typeof LifeItemRepeat.Type;

const LifeItemTitle = TrimmedNonEmptyString.check(Schema.isMaxLength(200));
const LifeItemNotes = Schema.String.check(Schema.isMaxLength(4000));

export const LifeItem = Schema.Struct({
  id: LifeItemId,
  title: TrimmedNonEmptyString,
  notes: Schema.optional(Schema.String),
  status: LifeItemStatus,
  dueAt: Schema.optional(IsoDateTime),
  repeat: Schema.optional(LifeItemRepeat),
  /** Times a repeating item was completed; 1 at most for a one-off. */
  completedCount: Schema.Int,
  completedAt: Schema.optional(IsoDateTime),
  createdAt: IsoDateTime,
  updatedAt: IsoDateTime,
});
export type LifeItem = typeof LifeItem.Type;

/** Whether the server reaches Temporal. Items still save while it is down; due times catch up. */
export const LifeEngineStatus = Schema.Struct({
  state: Schema.Literals(["connecting", "connected", "unavailable"]),
  address: Schema.String,
  message: Schema.optional(Schema.String),
});
export type LifeEngineStatus = typeof LifeEngineStatus.Type;

export const LifeItemListInput = Schema.Struct({});
export type LifeItemListInput = typeof LifeItemListInput.Type;

export const LifeItemListResult = Schema.Struct({
  items: ForwardCompatibleArray(LifeItem),
  engine: LifeEngineStatus,
});
export type LifeItemListResult = typeof LifeItemListResult.Type;

export const LifeItemCreateInput = Schema.Struct({
  title: LifeItemTitle,
  notes: Schema.optional(LifeItemNotes),
  dueAt: Schema.optional(
    IsoDateTime.annotate({ description: "ISO 8601 with offset. Omit for an undated item." }),
  ),
  repeat: Schema.optional(LifeItemRepeat),
});
export type LifeItemCreateInput = typeof LifeItemCreateInput.Type;

export const LifeItemUpdateInput = Schema.Struct({
  id: LifeItemId,
  title: Schema.optional(LifeItemTitle),
  notes: Schema.optional(Schema.NullOr(LifeItemNotes)),
  dueAt: Schema.optional(
    Schema.NullOr(IsoDateTime).annotate({
      description: "A new due time snoozes or reschedules the item. `null` clears it.",
    }),
  ),
  repeat: Schema.optional(Schema.NullOr(LifeItemRepeat)),
});
export type LifeItemUpdateInput = typeof LifeItemUpdateInput.Type;

/** Each action has its reverse: complete ↔ reopen, archive ↔ restore. */
export const LifeItemAction = Schema.Literals(["complete", "reopen", "archive", "restore"]);
export type LifeItemAction = typeof LifeItemAction.Type;

export const LifeItemActInput = Schema.Struct({ id: LifeItemId, action: LifeItemAction });
export type LifeItemActInput = typeof LifeItemActInput.Type;

export const LifeItemDeleteInput = Schema.Struct({ id: LifeItemId });
export type LifeItemDeleteInput = typeof LifeItemDeleteInput.Type;

export const LifeItemDeleteResult = Schema.Struct({ id: LifeItemId });
export type LifeItemDeleteResult = typeof LifeItemDeleteResult.Type;

export class LifeItemError extends Schema.TaggedError<LifeItemError>()("LifeItemError", {
  message: Schema.String,
  itemId: Schema.optional(LifeItemId),
  cause: Schema.optional(Schema.Defect()),
}) {}
