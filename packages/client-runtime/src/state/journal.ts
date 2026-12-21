import { WS_METHODS } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createAtomCommandScheduler,
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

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
