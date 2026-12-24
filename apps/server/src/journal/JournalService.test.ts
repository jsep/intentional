// oxlint-disable effecttsgo/node-builtin-import -- Builds a fixture database outside Effect, as Intentional's Python app would.
import * as NodeSqlite from "node:sqlite";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

import { assert, it } from "@effect/vitest";
import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import { JournalEntryId } from "@t3tools/contracts/baseSchemas";
import * as ConfigProvider from "effect/ConfigProvider";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Layer from "effect/Layer";

import * as Sqlite from "../persistence/Sqlite.ts";
import * as Journal from "./JournalService.ts";

// A database shaped like Intentional's journal_store.py writes it.
const intentionalDb = () => {
  const dir = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "intentional-import-"));
  const path = NodePath.join(dir, "intentional.sqlite3");
  const db = new NodeSqlite.DatabaseSync(path);
  db.exec(`
    CREATE TABLE journal (id TEXT PRIMARY KEY, day TEXT NOT NULL, kind TEXT NOT NULL,
      text TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', source_id TEXT);
    CREATE TABLE journal_order (journal_id TEXT PRIMARY KEY, position INTEGER NOT NULL);
    CREATE TABLE water (day TEXT PRIMARY KEY, count INTEGER NOT NULL CHECK(count>=0));
    INSERT INTO journal VALUES
      ('a', '2026-10-22', 'task', 'Write plan', 'done', '2026-10-22T10:00:00+00:00',
        '2026-10-22T10:00:00+00:00', '', NULL),
      ('b', '2026-10-22', 'note', 'Felt good', 'open', '2026-10-22T09:00:00+00:00',
        '2026-10-22T09:00:00+00:00', 'details', 'mail:1');
    INSERT INTO journal_order VALUES ('a', 0), ('b', 1);
    INSERT INTO water VALUES ('2026-10-22', 5);
  `);
  db.close();
  return path;
};

const layerWith = (env: Record<string, string>) =>
  Journal.layer.pipe(
    Layer.provideMerge(Layer.merge(Sqlite.layerMemory, NodeCrypto.layerSecureRandom)),
    Layer.provide(ConfigProvider.layer(ConfigProvider.fromUnknown(env))),
  );

it.layer(layerWith({}))("JournalService", (it) => {
  it.effect("adds, edits, moves, reorders and deletes entries", () =>
    Effect.gen(function* () {
      const journal = yield* Journal.JournalService;
      const day = "2027-01-04";
      const first = yield* journal.create({ day, text: "Plan the week" });
      assert.strictEqual(first.kind, "task");
      assert.strictEqual(first.status, "open");
      const second = yield* journal.create({ day, text: "Standup", kind: "event" });
      const third = yield* journal.create({ day, text: "Idea", kind: "note", description: "d" });

      const done = yield* journal.update({ id: first.id, status: "done" });
      assert.strictEqual(done.status, "done");
      assert.strictEqual(done.text, "Plan the week");

      const reordered = yield* journal.reorder({ day, ids: [third.id, first.id, second.id] });
      assert.deepStrictEqual(
        reordered.entries.map((entry) => entry.text),
        ["Idea", "Plan the week", "Standup"],
      );

      // A moved entry joins the end of its new day and leaves the old one.
      yield* journal.update({ id: third.id, day: "2027-01-05" });
      const after = yield* journal.day(day);
      assert.deepStrictEqual(
        after.entries.map((entry) => entry.text),
        ["Plan the week", "Standup"],
      );
      assert.strictEqual((yield* journal.day("2027-01-05")).entries[0]?.text, "Idea");

      const stale = yield* journal.reorder({ day, ids: [third.id] }).pipe(Effect.exit);
      assert.isTrue(Exit.isFailure(stale));

      assert.deepStrictEqual(yield* journal.delete(second.id), { id: second.id, day });
      assert.strictEqual((yield* journal.day(day)).entries.length, 1);

      const badDay = yield* journal.day("2027-02-30").pipe(Effect.exit);
      assert.isTrue(Exit.isFailure(badDay));
    }),
  );

  it.effect("counts water without going below zero", () =>
    Effect.gen(function* () {
      const journal = yield* Journal.JournalService;
      const day = "2027-01-06";
      assert.strictEqual((yield* journal.adjustWater({ day, delta: -1 })).water, 0);
      yield* journal.adjustWater({ day, delta: 1 });
      assert.strictEqual((yield* journal.adjustWater({ day, delta: 1 })).water, 2);
      assert.strictEqual((yield* journal.adjustWater({ day, delta: -1 })).water, 1);
    }),
  );
});

it.effect("imports Intentional's Daily Log once, keeping order, descriptions and water", () => {
  const path = intentionalDb();
  return Effect.gen(function* () {
    const journal = yield* Journal.JournalService;
    const view = yield* journal.day("2026-10-22");
    assert.deepStrictEqual(
      view.entries.map((entry) => [entry.id, entry.text, entry.status, entry.description]),
      [
        ["a", "Write plan", "done", ""],
        ["b", "Felt good", "open", "details"],
      ],
    );
    assert.strictEqual(view.water, 5);
    // Imported entries are ordinary entries.
    yield* journal.delete(JournalEntryId.make("a"));
    assert.strictEqual((yield* journal.day("2026-10-22")).entries.length, 1);
  }).pipe(Effect.provide(layerWith({ T3CODE_INTENTIONAL_IMPORT_DB: path })));
});
