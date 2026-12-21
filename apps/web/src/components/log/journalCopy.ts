import {
  type AtomCommandResult,
  atomCommandFailureMessage,
  isAtomCommandInterrupted,
} from "@t3tools/client-runtime/state/runtime";
import type { JournalEntryKind, JournalEntryStatus } from "@t3tools/contracts";
import { msg } from "gt-react";

import type { MessageResolver } from "../../i18n/messages";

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

/** What to tell the user when a journal command failed, or null when it did not. */
export function journalCommandError(
  result: AtomCommandResult<unknown, unknown>,
  resolve: MessageResolver,
): string | null {
  if (result._tag === "Success" || isAtomCommandInterrupted(result)) return null;
  return atomCommandFailureMessage(result, resolve);
}
