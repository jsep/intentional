import { WS_METHODS } from "@t3tools/contracts/rpc";
import * as Atom from "effect/reactivity/Atom";
import type { M } from "gt-i18n";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  type AtomCommandResult,
  atomCommandFailureMessage,
  createAtomCommandScheduler,
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
  isAtomCommandInterrupted,
} from "./runtime.ts";

/** What to tell the user when a journal command failed, or null when it did not. */
export function journalCommandError(
  result: AtomCommandResult<unknown, unknown>,
  resolve: M,
): string | null {
  if (result._tag === "Success" || isAtomCommandInterrupted(result)) return null;
  return atomCommandFailureMessage(result, resolve);
}

export function createJournalEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  // One lane per environment, so a reorder never lands before the create or move sent ahead of it.
  const scheduler = createAtomCommandScheduler();
  const concurrency = {
    mode: "serial" as const,
    key: ({ environmentId }: { environmentId: string }) => environmentId,
  };
  return {
    day: createEnvironmentRpcSubscriptionAtomFamily(runtime, {
      label: "environment-data:journal:day",
      tag: WS_METHODS.journalSubscribeDay,
      idleTtlMs: 60_000,
    }),
    create: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:journal:create",
      tag: WS_METHODS.journalCreate,
      scheduler,
      concurrency,
    }),
    update: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:journal:update",
      tag: WS_METHODS.journalUpdate,
      scheduler,
      concurrency,
    }),
    remove: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:journal:delete",
      tag: WS_METHODS.journalDelete,
      scheduler,
      concurrency,
    }),
    reorder: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:journal:reorder",
      tag: WS_METHODS.journalReorder,
      scheduler,
      concurrency,
    }),
    adjustWater: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:journal:adjust-water",
      tag: WS_METHODS.journalAdjustWater,
      scheduler,
      concurrency,
    }),
  };
}
