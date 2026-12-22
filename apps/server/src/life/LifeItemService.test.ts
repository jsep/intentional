import { assert, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";

import * as Sqlite from "../persistence/Sqlite.ts";
import * as LifeItems from "./LifeItemService.ts";

// Nothing listens on port 1, so the engine stays unavailable and items only touch SQLite.
const layer = LifeItems.layer.pipe(
  Layer.provideMerge(
    Layer.mergeAll(Sqlite.layerMemory, NodeCrypto.layerSecureRandom, NodeServices.layer),
  ),
  Layer.provide(
    ConfigProvider.layer(ConfigProvider.fromUnknown({ T3CODE_TEMPORAL_ADDRESS: "127.0.0.1:1" })),
  ),
);

it("nextOccurrence clamps month ends without drifting and skips missed occurrences", () => {
  const monthly = { every: 1, unit: "month" } as const;
  const jan31 = "2027-01-31T14:00:00.000Z";
  const feb = LifeItems.nextOccurrence(jan31, monthly, Date.parse(jan31));
  assert.strictEqual(feb.slice(0, 10), "2027-02-28");
  // Counted from the anchor, so March is back on the 31st rather than the 28th.
  const mar = LifeItems.nextOccurrence(jan31, monthly, Date.parse(feb));
  assert.strictEqual(mar.slice(0, 10), "2027-03-31");

  const daily = { every: 1, unit: "day" } as const;
  const tenDaysLate = Date.parse("2027-01-11T15:00:00.000Z");
  assert.strictEqual(
    LifeItems.nextOccurrence("2027-01-01T14:00:00.000Z", daily, tenDaysLate),
    "2027-01-12T14:00:00.000Z",
  );
});

it.layer(layer)("LifeItemService", (it) => {
  it.effect("moves items through each action and its reverse", () =>
    Effect.gen(function* () {
      const life = yield* LifeItems.LifeItemService;

      const bill = yield* life.create({ title: "Pay rent", dueAt: "2027-02-01T14:00:00.000Z" });
      assert.strictEqual(bill.status, "open");

      const done = yield* life.act({ id: bill.id, action: "complete" });
      assert.strictEqual(done.status, "done");
      assert.strictEqual(done.completedCount, 1);
      const reopened = yield* life.act({ id: bill.id, action: "reopen" });
      assert.strictEqual(reopened.status, "open");

      // A repeating item never closes: completing it moves the due time forward.
      const chore = yield* life.create({
        title: "Water plants",
        dueAt: "2027-02-01T14:00:00.000Z",
        repeat: { every: 1, unit: "week" },
      });
      const next = yield* life.act({ id: chore.id, action: "complete" });
      assert.strictEqual(next.status, "open");
      assert.strictEqual(next.dueAt, "2027-02-08T14:00:00.000Z");

      // Restore returns an item to what it was, so an archived done item stays done.
      yield* life.act({ id: bill.id, action: "complete" });
      const archived = yield* life.act({ id: bill.id, action: "archive" });
      assert.strictEqual(archived.status, "archived");
      const restored = yield* life.act({ id: bill.id, action: "restore" });
      assert.strictEqual(restored.status, "done");

      const wrongState = yield* Effect.exit(life.act({ id: bill.id, action: "restore" }));
      assert.isTrue(Exit.isFailure(wrongState));

      // A due time already past makes the item due at once, without waiting for Temporal.
      const snoozed = yield* life.update({ id: chore.id, dueAt: "1970-01-01T00:00:00.000Z" });
      assert.strictEqual(snoozed.status, "due");

      const listed = yield* life.list();
      assert.deepStrictEqual(
        listed.items.map((item) => [item.title, item.status]),
        [
          ["Water plants", "due"],
          ["Pay rent", "done"],
        ],
      );
      assert.notStrictEqual(listed.engine.state, "connected");

      yield* life.delete(bill.id);
      assert.strictEqual((yield* life.list()).items.length, 1);
    }),
  );
});
