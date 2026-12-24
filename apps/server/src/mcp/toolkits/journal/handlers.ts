import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { type JournalError } from "@t3tools/contracts/journal";
import * as Effect from "effect/Effect";
import * as Journal from "../../../journal/JournalService.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { JournalToolkit } from "./tools.ts";

const toFailure = (error: JournalError) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: error.message });

const linkedCallers = { refused: "change this environment's Daily Log" } as const;

export const layer = McpToolAccess.toLayer(JournalToolkit, {
  t3_log_read: McpToolAccess.reads(({ day }) =>
    Journal.JournalService.pipe(
      Effect.flatMap((journal) => journal.day(day)),
      Effect.mapError(toFailure),
    ),
  ),
  t3_log_set: McpToolAccess.writes(
    ({ id, day, text, kind, description, status }) =>
      Effect.gen(function* () {
        const journal = yield* Journal.JournalService;
        if (id !== undefined) {
          return { entry: yield* journal.update({ id, day, text, kind, description, status }) };
        }
        if (day === undefined || text === undefined) {
          return yield* new OrchestratorMcpFailure({
            code: "invalid_request",
            message: "A new Daily Log entry needs a `day` and `text`.",
          });
        }
        return { entry: yield* journal.create({ day, text, kind, description, status }) };
      }).pipe(Effect.catchTags({ JournalError: (error) => Effect.fail(toFailure(error)) })),
    { linkedCallers },
  ),
  t3_log_delete: McpToolAccess.writes(
    ({ id }) =>
      Journal.JournalService.pipe(
        Effect.flatMap((journal) => journal.delete(id)),
        Effect.mapError(toFailure),
      ),
    { linkedCallers },
  ),
});
