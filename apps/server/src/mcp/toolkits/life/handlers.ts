import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { type LifeItemError } from "@t3tools/contracts/lifeItem";
import * as Effect from "effect/Effect";
import * as LifeItems from "../../../life/LifeItemService.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { LifeToolkit } from "./tools.ts";

const toFailure = (error: LifeItemError) =>
  new OrchestratorMcpFailure({ code: "invalid_request", message: error.message });

const linkedCallers = { refused: "change this environment's life items" } as const;

export const layer = McpToolAccess.toLayer(LifeToolkit, {
  t3_life_list: McpToolAccess.reads(() =>
    LifeItems.LifeItemService.pipe(
      Effect.flatMap((life) => life.list()),
      Effect.mapError(toFailure),
    ),
  ),
  t3_life_set: McpToolAccess.writes(
    ({ id, title, notes, dueAt, repeat }) =>
      Effect.gen(function* () {
        const life = yield* LifeItems.LifeItemService;
        if (id !== undefined) {
          return { item: yield* life.update({ id, title, notes, dueAt, repeat }) };
        }
        if (title === undefined) {
          return yield* new OrchestratorMcpFailure({
            code: "invalid_request",
            message: "A new life item needs a `title`.",
          });
        }
        return {
          item: yield* life.create({
            title,
            ...(notes === undefined || notes === null ? {} : { notes }),
            ...(dueAt === undefined || dueAt === null ? {} : { dueAt }),
            ...(repeat === undefined || repeat === null ? {} : { repeat }),
          }),
        };
      }).pipe(Effect.catchTags({ LifeItemError: (error) => Effect.fail(toFailure(error)) })),
    { linkedCallers },
  ),
  t3_life_act: McpToolAccess.writes(
    (input) =>
      LifeItems.LifeItemService.pipe(
        Effect.flatMap((life) => life.act(input)),
        Effect.map((item) => ({ item })),
        Effect.mapError(toFailure),
      ),
    { linkedCallers },
  ),
  t3_life_delete: McpToolAccess.writes(
    ({ id }) =>
      LifeItems.LifeItemService.pipe(
        Effect.flatMap((life) => life.delete(id)),
        Effect.mapError(toFailure),
      ),
    { linkedCallers },
  ),
});
