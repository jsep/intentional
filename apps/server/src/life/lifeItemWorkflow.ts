// Runs inside Temporal's deterministic workflow sandbox: import only `@temporalio/workflow` and
// types here. `Date.now()` is Temporal's replay-safe clock in this file.
import {
  condition,
  continueAsNew,
  defineSignal,
  proxyActivities,
  setHandler,
  workflowInfo,
} from "@temporalio/workflow";

export const LIFE_ITEM_WORKFLOW_TYPE = "lifeItemWorkflow";
export const LIFE_ITEM_RESCHEDULE_SIGNAL = "reschedule";
export const LIFE_ITEM_STOP_SIGNAL = "stop";

export interface LifeItemWorkflowInput {
  readonly itemId: string;
  readonly dueAt: string;
}

export interface LifeItemActivities {
  /** Moves the item from open to due, only if it is still open at that due time. */
  readonly markLifeItemDue: (input: { itemId: string; dueAt: string }) => Promise<void>;
}

const rescheduleSignal = defineSignal<[dueAt: string]>(LIFE_ITEM_RESCHEDULE_SIGNAL);
const stopSignal = defineSignal(LIFE_ITEM_STOP_SIGNAL);

const { markLifeItemDue } = proxyActivities<LifeItemActivities>({
  startToCloseTimeout: "30 seconds",
  retry: { initialInterval: "5 seconds", backoffCoefficient: 2, maximumInterval: "10 minutes" },
});

/**
 * One life item's clock: sleeps until its due time, marks it due, and ends. The server signals
 * every new due time (or starts a new run with it) and stops the clock when the item leaves `open`.
 */
export async function lifeItemWorkflow(input: LifeItemWorkflowInput): Promise<void> {
  let dueAt = input.dueAt;
  let changes = 0;
  let stopped = false;

  setHandler(rescheduleSignal, (next) => {
    dueAt = next;
    changes++;
  });
  setHandler(stopSignal, () => {
    stopped = true;
  });

  for (;;) {
    const seen = changes;
    // oxlint-disable-next-line effecttsgo/global-date -- Temporal's sandbox makes Date replay-safe.
    const waitMs = Date.parse(dueAt) - Date.now();
    if (waitMs > 0 && (await condition(() => stopped || changes !== seen, waitMs))) {
      if (stopped) return;
      if (workflowInfo().continueAsNewSuggested) {
        await continueAsNew<typeof lifeItemWorkflow>({ itemId: input.itemId, dueAt });
      }
      continue;
    }
    if (stopped) return;
    await markLifeItemDue({ itemId: input.itemId, dueAt });
    // A snooze can land while the activity runs; its new due time needs this clock.
    if (stopped || changes === seen) return;
  }
}
