import * as NodeSqlite from "node:sqlite";

import { JournalEntryKind, JournalEntryStatus, JournalError } from "@t3tools/contracts/journal";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

// Reads the Daily Log tables of Intentional's Python app (journal_store.py). The file is opened
// read-only; point T3CODE_INTENTIONAL_IMPORT_DB at a copy taken while that app is stopped.

const ImportedEntry = Schema.Struct({
  id: Schema.String,
  day: Schema.String,
  kind: JournalEntryKind,
  text: Schema.String,
  description: Schema.String,
  status: JournalEntryStatus,
  position: Schema.NullOr(Schema.Int),
  sourceId: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
});

const ImportedWater = Schema.Struct({ day: Schema.String, count: Schema.Int });

const decodeEntries = Schema.decodeUnknownEffect(Schema.Array(ImportedEntry));
const decodeWater = Schema.decodeUnknownEffect(Schema.Array(ImportedWater));

const importError = (cause: unknown) =>
  new JournalError({ message: "Could not read Intentional's database.", cause });

export const readIntentionalJournal = Effect.fn("readIntentionalJournal")(function* (path: string) {
  const db = yield* Effect.acquireRelease(
    Effect.try({
      try: () => new NodeSqlite.DatabaseSync(path, { readOnly: true }),
      catch: importError,
    }),
    (db) => Effect.sync(() => db.close()),
  );
  const tables = new Set(
    yield* Effect.try({
      try: () =>
        db
          .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
          .all()
          .map((row) => String(row.name)),
      catch: importError,
    }),
  );
  const rows = yield* Effect.try({
    try: () =>
      db
        .prepare(
          `SELECT journal.id AS id, day, kind, text, COALESCE(description, '') AS description,
            status, ${tables.has("journal_order") ? "journal_order.position" : "NULL"} AS position,
            source_id AS sourceId, created_at AS createdAt, updated_at AS updatedAt
          FROM journal
          ${tables.has("journal_order") ? "LEFT JOIN journal_order ON journal_order.journal_id = journal.id" : ""}`,
        )
        .all(),
    catch: importError,
  });
  const water = tables.has("water")
    ? yield* Effect.try({
        try: () => db.prepare("SELECT day, count FROM water WHERE count > 0").all(),
        catch: importError,
      })
    : [];
  return {
    entries: yield* decodeEntries(rows).pipe(Effect.mapError(importError)),
    water: yield* decodeWater(water).pipe(Effect.mapError(importError)),
  };
}, Effect.scoped);
