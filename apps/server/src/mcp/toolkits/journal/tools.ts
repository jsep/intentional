import {
  JournalDay,
  JournalDayView,
  JournalEntry,
  JournalEntryCreateInput,
  JournalEntryUpdateInput,
} from "@t3tools/contracts/journal";
import { JournalEntryId } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as Journal from "../../../journal/JournalService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    Journal.JournalService,
  ],
};

const LogReadTool = Tool.make("t3_log_read", {
  ...shared,
  description:
    "Read the user's Daily Log for one local day: tasks, events and notes in their order, with status, plus glasses of water.",
  parameters: Schema.Struct({ day: JournalDay }),
  success: JournalDayView,
})
  .annotate(Tool.Title, "Read Daily Log")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const LogSetTool = Tool.make("t3_log_set", {
  ...shared,
  description:
    "Add an entry to the user's Daily Log, or with `id` change one: its text, kind, description, status (open, done, canceled), or `day` to move it. New entries need `day` and `text` and default to an open task.",
  parameters: Schema.Struct({
    id: Schema.optionalKey(JournalEntryId.annotate({ description: "Change this entry." })),
    day: Schema.optionalKey(JournalDay),
    text: Schema.optionalKey(JournalEntryCreateInput.fields.text),
    kind: JournalEntryUpdateInput.fields.kind,
    description: JournalEntryUpdateInput.fields.description,
    status: JournalEntryUpdateInput.fields.status,
  }),
  success: Schema.Struct({ entry: JournalEntry }),
})
  .annotate(Tool.Title, "Set Daily Log entry")
  .annotate(Tool.Destructive, false);

const LogDeleteTool = Tool.make("t3_log_delete", {
  ...shared,
  description: "Delete a Daily Log entry, only when the user asks. Prefer status canceled.",
  parameters: Schema.Struct({ id: JournalEntryId }),
  success: Schema.Struct({ id: JournalEntryId, day: JournalDay }),
})
  .annotate(Tool.Title, "Delete Daily Log entry")
  .annotate(Tool.Destructive, true);

export const JournalToolkit = Toolkit.make(LogReadTool, LogSetTool, LogDeleteTool);
