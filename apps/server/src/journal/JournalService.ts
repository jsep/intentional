import {
  type JournalDay,
  type JournalDayView,
  type JournalEntry,
  type JournalEntryCreateInput,
  type JournalEntryDeleteResult,
  JournalEntryKind,
  JournalEntryStatus,
  type JournalEntryUpdateInput,
  JournalError,
  type JournalReorderInput,
  type JournalWaterInput,
} from "@t3tools/contracts/journal";
import { JournalEntryId } from "@t3tools/contracts/baseSchemas";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import { readIntentionalJournal } from "./intentionalImport.ts";

/** Stops a looping agent from filling one day. */
const MAX_ENTRIES_PER_DAY = 1_000;

export class JournalService extends Context.Service<
  JournalService,
  {
    readonly day: (day: JournalDay) => Effect.Effect<JournalDayView, JournalError>;
    readonly subscribeDay: (day: JournalDay) => Stream.Stream<JournalDayView, JournalError>;
    readonly create: (input: JournalEntryCreateInput) => Effect.Effect<JournalEntry, JournalError>;
    readonly update: (input: JournalEntryUpdateInput) => Effect.Effect<JournalEntry, JournalError>;
    readonly delete: (id: JournalEntryId) => Effect.Effect<JournalEntryDeleteResult, JournalError>;
    readonly reorder: (input: JournalReorderInput) => Effect.Effect<JournalDayView, JournalError>;
    readonly adjustWater: (input: JournalWaterInput) => Effect.Effect<JournalDayView, JournalError>;
  }
>()("t3/journal/JournalService") {}

const Row = Schema.Struct({
  id: JournalEntryId,
  day: Schema.String,
  kind: JournalEntryKind,
  text: Schema.String,
  description: Schema.String,
  status: JournalEntryStatus,
  createdAt: Schema.String,
  updatedAt: Schema.String,
});
const decodeRows = Schema.decodeUnknownEffect(Schema.Array(Row));

const fail = (message: string, extra?: { entryId?: JournalEntryId; cause?: unknown }) =>
  new JournalError({ message, ...extra });
const isJournalError = Schema.is(JournalError);

/** Real calendar days only: the schema lets 2026-02-31 through. */
const requireDay = (day: string) =>
  Option.match(DateTime.make(`${day}T00:00:00Z`), {
    onNone: () => Effect.fail(fail(`${day} is not a calendar day.`)),
    onSome: (parsed) =>
      DateTime.formatIsoDateUtc(parsed) === day
        ? Effect.succeed(day)
        : Effect.fail(fail(`${day} is not a calendar day.`)),
  });

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const random = yield* SecureRandom.SecureRandom;

  // Kept out of the numbered migrations so this fork never collides with upstream's sequence.
  yield* sql`
    CREATE TABLE IF NOT EXISTS intentional_journal_entries (
      entry_id TEXT PRIMARY KEY,
      day TEXT NOT NULL,
      kind TEXT NOT NULL,
      text TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL,
      position INTEGER,
      source_id TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `.pipe(Effect.orDie);
  yield* sql`
    CREATE INDEX IF NOT EXISTS intentional_journal_entries_day
    ON intentional_journal_entries (day)
  `.pipe(Effect.orDie);
  yield* sql`
    CREATE TABLE IF NOT EXISTS intentional_water (
      day TEXT PRIMARY KEY,
      count INTEGER NOT NULL CHECK (count >= 0)
    )
  `.pipe(Effect.orDie);
  yield* sql`
    CREATE TABLE IF NOT EXISTS intentional_imports (
      source TEXT PRIMARY KEY,
      imported_at TEXT NOT NULL
    )
  `.pipe(Effect.orDie);

  const changedDays = yield* PubSub.unbounded<string>();
  const notify = (...days: ReadonlyArray<string>) =>
    Effect.forEach(new Set(days), (day) => PubSub.publish(changedDays, day), { discard: true });

  const columns = sql`entry_id AS "id", day, kind, text, description, status,
    created_at AS "createdAt", updated_at AS "updatedAt"`;

  const readEntry = (id: JournalEntryId) =>
    sql`SELECT ${columns} FROM intentional_journal_entries WHERE entry_id = ${id}`.pipe(
      Effect.flatMap(decodeRows),
      Effect.mapError((cause) => fail("Could not read the log entry.", { entryId: id, cause })),
      Effect.map((rows) => rows[0]),
      Effect.filterOrFail(
        (row): row is NonNullable<typeof row> => row !== undefined,
        () => fail(`No log entry has id ${id}.`, { entryId: id }),
      ),
    );

  const day: JournalService["Service"]["day"] = Effect.fn("JournalService.day")(function* (value) {
    yield* requireDay(value);
    const rows = yield* sql`
      SELECT ${columns} FROM intentional_journal_entries
      WHERE day = ${value}
      ORDER BY position IS NULL, position, created_at, entry_id
    `.pipe(
      NodeSqliteClient.readOnly,
      Effect.flatMap(decodeRows),
      Effect.mapError((cause) => fail("Could not read the log.", { cause })),
    );
    const water = yield* sql<{ count: number }>`
      SELECT count FROM intentional_water WHERE day = ${value}
    `.pipe(
      NodeSqliteClient.readOnly,
      Effect.mapError((cause) => fail("Could not read the water count.", { cause })),
    );
    return { day: value, entries: rows, water: water[0]?.count ?? 0 };
  });

  const subscribeDay: JournalService["Service"]["subscribeDay"] = (value) =>
    Stream.unwrap(
      Effect.gen(function* () {
        // Subscribe before reading so a change between the two is not lost.
        const subscription = yield* PubSub.subscribe(changedDays);
        return Stream.concat(
          Stream.fromEffect(day(value)),
          Stream.fromSubscription(subscription).pipe(
            Stream.filter((changed) => changed === value),
            Stream.mapEffect(() => day(value)),
          ),
        );
      }),
    );

  /** Runs a write, tells the affected days' subscribers, and maps unknown failures. */
  const commit = <A, E>(write: Effect.Effect<A, E>, message: string, days: (a: A) => string[]) =>
    sql.withTransaction(write).pipe(
      Effect.mapError((cause) => (isJournalError(cause) ? cause : fail(message, { cause }))),
      Effect.tap((value) => notify(...days(value))),
      // Uninterruptible so a cancelled request cannot commit without telling subscribers.
      Effect.uninterruptible,
    );

  const create: JournalService["Service"]["create"] = Effect.fn("JournalService.create")(
    function* (input) {
      yield* requireDay(input.day);
      const now = DateTime.formatIso(yield* DateTime.now);
      const id = JournalEntryId.make(yield* random.uuidV4());
      return yield* commit(
        Effect.gen(function* () {
          const counted = yield* sql<{ count: number }>`
            SELECT COUNT(*) AS "count" FROM intentional_journal_entries WHERE day = ${input.day}
          `;
          if ((counted[0]?.count ?? 0) >= MAX_ENTRIES_PER_DAY) {
            return yield* fail(`${input.day} already has ${MAX_ENTRIES_PER_DAY} entries.`);
          }
          yield* sql`
            INSERT INTO intentional_journal_entries
              (entry_id, day, kind, text, description, status, created_at, updated_at)
            VALUES (${id}, ${input.day}, ${input.kind ?? "task"}, ${input.text},
              ${input.description ?? ""}, ${input.status ?? "open"}, ${now}, ${now})
          `;
          return yield* readEntry(id);
        }),
        "Could not save the log entry.",
        (entry) => [entry.day],
      );
    },
  );

  const update: JournalService["Service"]["update"] = Effect.fn("JournalService.update")(
    function* (input) {
      if (input.day !== undefined) yield* requireDay(input.day);
      const now = DateTime.formatIso(yield* DateTime.now);
      const current = yield* readEntry(input.id);
      const moved = input.day !== undefined && input.day !== current.day;
      const entry = yield* commit(
        Effect.gen(function* () {
          yield* sql`
            UPDATE intentional_journal_entries
            SET day = ${input.day ?? current.day}, kind = ${input.kind ?? current.kind},
              text = ${input.text ?? current.text},
              description = ${input.description ?? current.description},
              status = ${input.status ?? current.status},
              position = CASE WHEN ${moved ? 1 : 0} = 1 THEN NULL ELSE position END,
              updated_at = ${now}
            WHERE entry_id = ${input.id}
          `;
          return yield* readEntry(input.id);
        }),
        "Could not save the log entry.",
        (entry) => [current.day, entry.day],
      );
      return entry;
    },
  );

  const remove: JournalService["Service"]["delete"] = Effect.fn("JournalService.delete")(
    function* (id) {
      const current = yield* readEntry(id);
      yield* commit(
        sql`DELETE FROM intentional_journal_entries WHERE entry_id = ${id}`,
        "Could not delete the log entry.",
        () => [current.day],
      );
      return { id, day: current.day };
    },
  );

  const reorder: JournalService["Service"]["reorder"] = Effect.fn("JournalService.reorder")(
    function* (input) {
      yield* requireDay(input.day);
      if (new Set(input.ids).size !== input.ids.length) {
        return yield* fail("The order lists an entry twice.");
      }
      yield* commit(
        Effect.gen(function* () {
          const current = yield* sql<{ id: string }>`
            SELECT entry_id AS "id" FROM intentional_journal_entries WHERE day = ${input.day}
          `;
          const onDay = new Set(current.map((row) => row.id));
          if (!input.ids.every((id) => onDay.has(id))) {
            return yield* fail("The log changed. Refresh it and reorder again.");
          }
          yield* Effect.forEach(
            input.ids,
            (id, position) =>
              sql`UPDATE intentional_journal_entries SET position = ${position}
                WHERE entry_id = ${id}`,
            { discard: true },
          );
        }),
        "Could not reorder the log.",
        () => [input.day],
      );
      return yield* day(input.day);
    },
  );

  const adjustWater: JournalService["Service"]["adjustWater"] = Effect.fn(
    "JournalService.adjustWater",
  )(function* (input) {
    yield* requireDay(input.day);
    yield* commit(
      sql`
        INSERT INTO intentional_water (day, count) VALUES (${input.day}, MAX(0, ${input.delta}))
        ON CONFLICT (day) DO UPDATE SET count = MAX(0, count + ${input.delta})
      `,
      "Could not save the water count.",
      () => [input.day],
    );
    return yield* day(input.day);
  });

  // One-time import from a copy of Intentional's database. Existing ids are kept, so a second
  // run is harmless, but the recorded source stops it from re-adding entries deleted here.
  const importPath = yield* Config.option(Config.String("T3CODE_INTENTIONAL_IMPORT_DB"));
  if (Option.isSome(importPath)) {
    yield* Effect.gen(function* () {
      const source = `intentional-journal:${importPath.value}`;
      const done = yield* sql`SELECT 1 FROM intentional_imports WHERE source = ${source}`;
      if (done.length > 0) return;
      const snapshot = yield* readIntentionalJournal(importPath.value);
      const now = DateTime.formatIso(yield* DateTime.now);
      yield* sql.withTransaction(
        Effect.gen(function* () {
          yield* Effect.forEach(
            snapshot.entries,
            (entry) => sql`
              INSERT INTO intentional_journal_entries (entry_id, day, kind, text, description,
                status, position, source_id, created_at, updated_at)
              VALUES (${entry.id}, ${entry.day}, ${entry.kind}, ${entry.text},
                ${entry.description}, ${entry.status}, ${entry.position}, ${entry.sourceId},
                ${entry.createdAt}, ${entry.updatedAt})
              ON CONFLICT (entry_id) DO NOTHING
            `,
            { discard: true },
          );
          yield* Effect.forEach(
            snapshot.water,
            (water) => sql`
              INSERT INTO intentional_water (day, count) VALUES (${water.day}, ${water.count})
              ON CONFLICT (day) DO NOTHING
            `,
            { discard: true },
          );
          yield* sql`INSERT INTO intentional_imports (source, imported_at)
            VALUES (${source}, ${now})`;
        }),
      );
      yield* Effect.logInfo("Imported Intentional's Daily Log", {
        entries: snapshot.entries.length,
        waterDays: snapshot.water.length,
      });
    }).pipe(
      Effect.catchCause((cause) => Effect.logWarning("Intentional import failed", { cause })),
    );
  }

  return JournalService.of({
    day,
    subscribeDay,
    create,
    update,
    delete: remove,
    reorder,
    adjustWater,
  });
});

export const layer = Layer.effect(JournalService, make);
