import {
  LifeEngineStatus,
  LifeItem,
  LifeItemAction,
  LifeItemCreateInput,
  LifeItemUpdateInput,
} from "@t3tools/contracts/lifeItem";
import { LifeItemId } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Schema from "effect/Schema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";
import * as LifeItems from "../../../life/LifeItemService.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";

const shared = {
  failure: OrchestratorMcpFailure,
  failureMode: "return" as const,
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    LifeItems.LifeItemService,
  ],
};

const LifeListTool = Tool.make("t3_life_list", {
  ...shared,
  description:
    "List the user's life items (reminders, chores, bills, follow-ups outside code) with ids, status and due times. Due items first.",
  success: Schema.Struct({ items: Schema.Array(LifeItem), engine: LifeEngineStatus }),
})
  .annotate(Tool.Title, "List life items")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true);

const LifeSetTool = Tool.make("t3_life_set", {
  ...shared,
  description:
    "Create a life item for something the user must do or follow up on outside code, or with `id` change one. A `dueAt` makes it come due at that time, durably, even across restarts; a new `dueAt` snoozes it. `repeat` makes completing it schedule the next occurrence. Use `t3_life_act` to complete, reopen, archive or restore.",
  parameters: Schema.Struct({
    id: Schema.optionalKey(LifeItemId.annotate({ description: "Update this item." })),
    title: Schema.optionalKey(LifeItemCreateInput.fields.title),
    notes: LifeItemUpdateInput.fields.notes,
    dueAt: LifeItemUpdateInput.fields.dueAt,
    repeat: LifeItemUpdateInput.fields.repeat,
  }),
  success: Schema.Struct({ item: LifeItem }),
})
  .annotate(Tool.Title, "Set life item")
  .annotate(Tool.Destructive, false);

const LifeActTool = Tool.make("t3_life_act", {
  ...shared,
  description:
    "Complete, reopen, archive or restore a life item. Completing a repeating item moves it to its next due time.",
  parameters: Schema.Struct({ id: LifeItemId, action: LifeItemAction }),
  success: Schema.Struct({ item: LifeItem }),
})
  .annotate(Tool.Title, "Update life item status")
  .annotate(Tool.Destructive, false);

const LifeDeleteTool = Tool.make("t3_life_delete", {
  ...shared,
  description: "Delete a life item for good, only when the user asks. Prefer archiving.",
  parameters: Schema.Struct({ id: LifeItemId }),
  success: Schema.Struct({ id: LifeItemId }),
})
  .annotate(Tool.Title, "Delete life item")
  .annotate(Tool.Destructive, true);

export const LifeToolkit = Toolkit.make(LifeListTool, LifeSetTool, LifeActTool, LifeDeleteTool);
