import {
  type LifeEngineStatus,
  type LifeItem,
  type LifeItemActInput,
  type LifeItemCreateInput,
  type LifeItemDeleteResult,
  LifeItemError,
  type LifeItemListResult,
  LifeItemRepeat,
  LifeItemStatus,
  type LifeItemUpdateInput,
} from "@t3tools/contracts/lifeItem";
import { LifeItemId } from "@t3tools/contracts/baseSchemas";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import type { Client } from "@temporalio/client";
import * as Cause from "effect/Cause";
import * as Config from "effect/Config";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as Stream from "effect/Stream";

import { forkParked } from "../serverActivation.ts";
import {
  LIFE_ITEM_RESCHEDULE_SIGNAL,
  LIFE_ITEM_STOP_SIGNAL,
  LIFE_ITEM_WORKFLOW_TYPE,
  type LifeItemActivities,
  type LifeItemWorkflowInput,
} from "./lifeItemWorkflow.ts";
import { LIFE_WORKFLOW_BUNDLE_FILE } from "./lifeWorkflowBundle.ts";

/** Stops a looping agent from filling the table. */
const MAX_LIFE_ITEMS = 5_000;
/** Closed items beyond this many stay stored but leave the live list. */
const LIST_LIMIT = 500;
const RECONNECT_DELAY = "15 seconds";

export class LifeItemService extends Context.Service<
  LifeItemService,
  {
    readonly list: () => Effect.Effect<LifeItemListResult, LifeItemError>;
    readonly subscribeList: () => Stream.Stream<LifeItemListResult, LifeItemError>;
    readonly create: (input: LifeItemCreateInput) => Effect.Effect<LifeItem, LifeItemError>;
    readonly update: (input: LifeItemUpdateInput) => Effect.Effect<LifeItem, LifeItemError>;
    readonly act: (input: LifeItemActInput) => Effect.Effect<LifeItem, LifeItemError>;
    readonly delete: (id: LifeItemId) => Effect.Effect<LifeItemDeleteResult, LifeItemError>;
  }
>()("t3/life/LifeItemService") {}

const Row = Schema.Struct({
  id: LifeItemId,
  title: Schema.String,
  notes: Schema.NullOr(Schema.String),
  status: LifeItemStatus,
  archivedFrom: Schema.NullOr(LifeItemStatus),
  dueAt: Schema.NullOr(Schema.String),
  repeat: Schema.NullOr(Schema.fromJsonString(LifeItemRepeat)),
  completedCount: Schema.Int,
  completedAt: Schema.NullOr(Schema.String),
  createdAt: Schema.String,
  updatedAt: Schema.String,
});
type Row = typeof Row.Type;

const decodeRows = Schema.decodeUnknownEffect(Schema.Array(Row));
const encodeRepeat = Schema.encodeSync(Schema.fromJsonString(LifeItemRepeat));

const toItem = (row: Row): LifeItem => ({
  id: row.id,
  title: row.title,
  ...(row.notes === null ? {} : { notes: row.notes }),
  status: row.status,
  ...(row.dueAt === null ? {} : { dueAt: row.dueAt }),
  ...(row.repeat === null ? {} : { repeat: row.repeat }),
  completedCount: row.completedCount,
  ...(row.completedAt === null ? {} : { completedAt: row.completedAt }),
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

const fail = (message: string, extra?: { itemId?: LifeItemId; cause?: unknown }) =>
  new LifeItemError({ message, ...extra });

const workflowIdOf = (id: string) => `life-item:${id}`;

/** An item with a due time is open until that time and due after it. */
const liveStatus = (dueAt: string | null, now: number): "open" | "due" =>
  dueAt !== null && Date.parse(dueAt) <= now ? "due" : "open";

/** The due time an item's Temporal clock should hold, or `null` when it should not run. */
const clockTarget = (row: Pick<Row, "status" | "dueAt">) =>
  row.status === "open" && row.dueAt !== null ? row.dueAt : null;

const parseDueAt = (dueAt: string) =>
  Option.match(DateTime.make(dueAt), {
    onNone: () => Effect.fail(fail(`dueAt "${dueAt}" is not an ISO 8601 date-time.`)),
    onSome: (parsed) => Effect.succeed(DateTime.formatIso(parsed)),
  });

/**
 * The first occurrence after `now`, counted from `from` in the server's local zone so a 9am item
 * stays at 9am across DST and a month-end item clamps without drifting.
 */
export const nextOccurrence = (from: string, repeat: LifeItemRepeat, now: number): string => {
  const anchor = DateTime.makeZonedUnsafe(from, { timeZone: DateTime.zoneMakeLocal() });
  const step = repeat.unit === "month" ? "months" : repeat.unit === "week" ? "weeks" : "days";
  for (let k = 1; ; k++) {
    const next = DateTime.add(anchor, { [step]: k * repeat.every });
    if (DateTime.toEpochMillis(next) > now) return DateTime.formatIso(next);
  }
};

const isLifeItemError = Schema.is(LifeItemError);

type Transition = Pick<Row, "status" | "archivedFrom" | "dueAt" | "completedCount" | "completedAt">;

/** What an action does to an item, or why it cannot. Each action has a reverse. */
const transition = (
  row: Row,
  action: LifeItemActInput["action"],
  nowMs: number,
  nowIso: string,
): Effect.Effect<Transition, LifeItemError> => {
  const isLive = row.status === "open" || row.status === "due";
  const wrongState = (verb: string) =>
    Effect.fail(fail(`Cannot ${verb} a life item that is ${row.status}.`, { itemId: row.id }));
  switch (action) {
    case "complete": {
      if (!isLive) return wrongState("complete");
      const counted = { ...row, completedCount: row.completedCount + 1, completedAt: nowIso };
      if (row.repeat === null) return Effect.succeed({ ...counted, status: "done" });
      const dueAt = nextOccurrence(row.dueAt ?? nowIso, row.repeat, nowMs);
      return Effect.succeed({ ...counted, dueAt, status: liveStatus(dueAt, nowMs) });
    }
    case "reopen":
      if (row.status !== "done") return wrongState("reopen");
      return Effect.succeed({ ...row, status: liveStatus(row.dueAt, nowMs) });
    case "archive":
      if (row.status === "archived") return wrongState("archive");
      return Effect.succeed({ ...row, status: "archived", archivedFrom: row.status });
    case "restore": {
      if (row.status !== "archived") return wrongState("restore");
      const restored = row.archivedFrom === "done" ? "done" : liveStatus(row.dueAt, nowMs);
      return Effect.succeed({ ...row, status: restored, archivedFrom: null });
    }
  }
};

const engineError = (cause: unknown) =>
  fail(cause instanceof Error ? cause.message : "Temporal is unreachable.", { cause });

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;
  const fs = yield* FileSystem.FileSystem;
  const bundlePath = `${import.meta.dirname}/${LIFE_WORKFLOW_BUNDLE_FILE}`;
  const prebuiltBundle = (yield* fs.exists(bundlePath).pipe(Effect.orElseSucceed(() => false)))
    ? bundlePath
    : undefined;
  const random = yield* SecureRandom.SecureRandom;
  const context = yield* Effect.context<never>();
  const runPromise = Effect.runPromiseWith(context);

  const address = yield* Config.String("T3CODE_TEMPORAL_ADDRESS").pipe(
    Config.withDefault("localhost:7233"),
  );
  const namespace = yield* Config.String("T3CODE_TEMPORAL_NAMESPACE").pipe(
    Config.withDefault("default"),
  );
  const taskQueue = yield* Config.String("T3CODE_TEMPORAL_TASK_QUEUE").pipe(
    Config.withDefault("t3-life"),
  );

  // Kept out of the numbered migrations so this fork never collides with upstream's sequence.
  yield* sql`
    CREATE TABLE IF NOT EXISTS life_items (
      item_id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      notes TEXT,
      status TEXT NOT NULL,
      archived_from TEXT,
      due_at TEXT,
      repeat_json TEXT,
      completed_count INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT,
      clock_pending INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )
  `.pipe(Effect.orDie);

  const changes = yield* PubSub.sliding<void>(1);
  const notifyChanged = PubSub.publish(changes, undefined).pipe(Effect.asVoid);
  const engine = yield* Ref.make<LifeEngineStatus>({ state: "connecting", address });
  const client = yield* Ref.make<Client | undefined>(undefined);
  const setEngine = (status: LifeEngineStatus) =>
    Ref.set(engine, status).pipe(Effect.andThen(notifyChanged));

  const columns = sql`item_id AS "id", title, notes, status, archived_from AS "archivedFrom",
    due_at AS "dueAt", repeat_json AS "repeat", completed_count AS "completedCount",
    completed_at AS "completedAt", created_at AS "createdAt", updated_at AS "updatedAt"`;

  const readRow = (id: LifeItemId) =>
    sql`SELECT ${columns} FROM life_items WHERE item_id = ${id}`.pipe(
      Effect.flatMap(decodeRows),
      Effect.map((rows) => rows[0]),
      Effect.mapError((cause) => fail("Could not read the life item.", { itemId: id, cause })),
    );

  const requireRow = (id: LifeItemId) =>
    readRow(id).pipe(
      Effect.filterOrFail(
        (row): row is Row => row !== undefined,
        () => fail(`No life item has id ${id}. Call t3_life_list.`, { itemId: id }),
      ),
    );

  const list = Effect.fn("LifeItemService.list")(function* () {
    const rows = yield* sql`
      SELECT ${columns}
      FROM life_items
      ORDER BY
        CASE status WHEN 'due' THEN 0 WHEN 'open' THEN 1 WHEN 'done' THEN 2 ELSE 3 END,
        due_at IS NULL, due_at, updated_at DESC
      LIMIT ${LIST_LIMIT}
    `.pipe(
      NodeSqliteClient.readOnly,
      Effect.flatMap(decodeRows),
      Effect.mapError((cause) => fail("Could not read life items.", { cause })),
    );
    return { items: rows.map(toItem), engine: yield* Ref.get(engine) };
  });

  const subscribeList: LifeItemService["Service"]["subscribeList"] = () =>
    Stream.unwrap(
      Effect.gen(function* () {
        // Subscribe before reading so a change between the two is not lost.
        const subscription = yield* PubSub.subscribe(changes);
        return Stream.concat(
          Stream.fromEffect(list()),
          Stream.fromSubscription(subscription).pipe(Stream.mapEffect(() => list())),
        );
      }),
    );

  /** Points the item's Temporal clock at its current state. Leaves it pending while offline. */
  const syncClock = Effect.fn("LifeItemService.syncClock")(
    function* (row: Row) {
      const temporal = yield* Ref.get(client);
      if (temporal === undefined) return;
      const target = clockTarget(row);
      const workflowId = workflowIdOf(row.id);
      yield* Effect.tryPromise({
        try: async () => {
          if (target === null) {
            await temporal.workflow
              .getHandle(workflowId)
              .signal(LIFE_ITEM_STOP_SIGNAL)
              .catch((error: unknown) => {
                if (!isWorkflowNotFound(error)) throw error;
              });
            return;
          }
          const input: LifeItemWorkflowInput = { itemId: row.id, dueAt: target };
          await temporal.workflow.signalWithStart(LIFE_ITEM_WORKFLOW_TYPE, {
            workflowId,
            taskQueue,
            args: [input],
            signal: LIFE_ITEM_RESCHEDULE_SIGNAL,
            signalArgs: [target],
          });
        },
        catch: (cause) =>
          fail("Could not reach the item's Temporal clock.", { itemId: row.id, cause }),
      });
      // A newer write keeps its own pending flag.
      yield* sql`
      UPDATE life_items SET clock_pending = 0
      WHERE item_id = ${row.id} AND updated_at = ${row.updatedAt}
    `;
    },
    Effect.catchCause((cause) => Effect.logWarning("Life item clock sync failed", { cause })),
  );

  const save = <E>(write: Effect.Effect<ReadonlyArray<unknown>, E>, itemId?: LifeItemId) =>
    sql.withTransaction(write.pipe(Effect.flatMap(decodeRows))).pipe(
      Effect.mapError((cause) =>
        isLifeItemError(cause)
          ? cause
          : fail("Could not save the life item.", { ...(itemId ? { itemId } : {}), cause }),
      ),
      Effect.map(([row]) => row),
      Effect.filterOrFail(
        (row): row is Row => row !== undefined,
        () => fail("The life item was not saved.", itemId ? { itemId } : undefined),
      ),
      Effect.tap(() => notifyChanged),
      // Uninterruptible so a cancelled request cannot commit without telling subscribers.
      Effect.uninterruptible,
      Effect.tap((row) => syncClock(row)),
      Effect.map(toItem),
    );

  const create: LifeItemService["Service"]["create"] = Effect.fn("LifeItemService.create")(
    function* (input) {
      const now = yield* DateTime.now;
      const nowIso = DateTime.formatIso(now);
      const dueAt = input.dueAt === undefined ? null : yield* parseDueAt(input.dueAt);
      const id = LifeItemId.make(`life:${yield* random.uuidV4()}`);
      const status = liveStatus(dueAt, DateTime.toEpochMillis(now));
      const repeat = input.repeat === undefined ? null : encodeRepeat(input.repeat);
      return yield* save(
        Effect.gen(function* () {
          const counted = yield* sql<{ count: number }>`
            SELECT COUNT(*) AS "count" FROM life_items
          `;
          if ((counted[0]?.count ?? 0) >= MAX_LIFE_ITEMS) {
            return yield* fail(`There are already ${MAX_LIFE_ITEMS} life items. Delete some.`);
          }
          return yield* sql`
            INSERT INTO life_items (item_id, title, notes, status, due_at, repeat_json,
              created_at, updated_at)
            VALUES (${id}, ${input.title}, ${input.notes ?? null}, ${status}, ${dueAt},
              ${repeat}, ${nowIso}, ${nowIso})
            RETURNING ${columns}
          `;
        }),
      );
    },
  );

  const update: LifeItemService["Service"]["update"] = Effect.fn("LifeItemService.update")(
    function* (input) {
      const now = yield* DateTime.now;
      const current = yield* requireRow(input.id);
      const dueAt =
        input.dueAt === undefined
          ? current.dueAt
          : input.dueAt === null
            ? null
            : yield* parseDueAt(input.dueAt);
      const repeat = input.repeat === undefined ? current.repeat : input.repeat;
      const notes = input.notes === undefined ? current.notes : input.notes;
      const isLive = current.status === "open" || current.status === "due";
      const status = isLive ? liveStatus(dueAt, DateTime.toEpochMillis(now)) : current.status;
      return yield* save(
        sql`
          UPDATE life_items
          SET title = ${input.title ?? current.title}, notes = ${notes}, status = ${status},
            due_at = ${dueAt}, repeat_json = ${repeat === null ? null : encodeRepeat(repeat)},
            clock_pending = 1, updated_at = ${DateTime.formatIso(now)}
          WHERE item_id = ${input.id}
          RETURNING ${columns}
        `,
        input.id,
      );
    },
  );

  const act: LifeItemService["Service"]["act"] = Effect.fn("LifeItemService.act")(function* ({
    id,
    action,
  }) {
    const now = yield* DateTime.now;
    const nowMs = DateTime.toEpochMillis(now);
    const nowIso = DateTime.formatIso(now);
    const row = yield* requireRow(id);
    const next = yield* transition(row, action, nowMs, nowIso);

    return yield* save(
      sql`
        UPDATE life_items
        SET status = ${next.status}, archived_from = ${next.archivedFrom}, due_at = ${next.dueAt},
          completed_count = ${next.completedCount}, completed_at = ${next.completedAt},
          clock_pending = 1, updated_at = ${nowIso}
        WHERE item_id = ${id}
        RETURNING ${columns}
      `,
      id,
    );
  });

  const remove: LifeItemService["Service"]["delete"] = Effect.fn("LifeItemService.delete")(
    function* (id) {
      const row = yield* requireRow(id);
      // A clock left running finds no row when it fires, so a failed stop is harmless.
      yield* syncClock({ ...row, status: "archived" });
      yield* sql`DELETE FROM life_items WHERE item_id = ${id}`.pipe(
        Effect.mapError((cause) => fail("Could not delete the life item.", { itemId: id, cause })),
        Effect.tap(() => notifyChanged),
        Effect.uninterruptible,
      );
      return { id };
    },
  );

  const markDue = Effect.fn("LifeItemService.markDue")(function* (input: {
    itemId: string;
    dueAt: string;
  }) {
    const nowIso = DateTime.formatIso(yield* DateTime.now);
    const updated = yield* sql`
      UPDATE life_items SET status = 'due', updated_at = ${nowIso}
      WHERE item_id = ${input.itemId} AND status = 'open' AND due_at = ${input.dueAt}
      RETURNING item_id
    `;
    if (updated.length > 0) yield* notifyChanged;
  });

  const activities: LifeItemActivities = {
    markLifeItemDue: (input) => runPromise(markDue(input)),
  };

  /** Catches up every clock that changed while Temporal was unreachable, or was lost with it. */
  const reconcile = Effect.fn("LifeItemService.reconcile")(function* () {
    const rows = yield* sql`
      SELECT ${columns} FROM life_items
      WHERE clock_pending = 1 OR (status = 'open' AND due_at IS NOT NULL)
    `.pipe(Effect.flatMap(decodeRows));
    yield* Effect.forEach(rows, syncClock, { concurrency: 4, discard: true });
  });

  const runEngine = Effect.scoped(
    Effect.gen(function* () {
      const { Client, Connection, NativeConnection, Worker } = yield* loadTemporal;
      const connection = yield* Effect.acquireRelease(
        Effect.tryPromise({
          try: () => Connection.connect({ address, connectTimeout: "5 seconds" }),
          catch: engineError,
        }),
        (connection) => Effect.promise(() => connection.close()),
      );
      const nativeConnection = yield* Effect.acquireRelease(
        Effect.tryPromise({ try: () => NativeConnection.connect({ address }), catch: engineError }),
        (connection) => Effect.promise(() => connection.close()),
      );
      const worker = yield* Effect.tryPromise({
        try: () =>
          Worker.create({
            connection: nativeConnection,
            namespace,
            taskQueue,
            // Packaged servers ship a bundle prebuilt at build time; dev bundles the source.
            ...(prebuiltBundle
              ? { workflowBundle: { codePath: prebuiltBundle } }
              : { workflowsPath: `${import.meta.dirname}/lifeItemWorkflow.ts` }),
            activities,
          }),
        catch: engineError,
      });
      const running = worker.run();
      yield* Effect.addFinalizer(() =>
        Effect.promise(async () => {
          if (worker.getState() === "RUNNING") worker.shutdown();
          await running.catch(() => undefined);
        }),
      );
      yield* Effect.acquireRelease(Ref.set(client, new Client({ connection, namespace })), () =>
        Ref.set(client, undefined),
      );
      yield* setEngine({ state: "connected", address });
      yield* reconcile().pipe(
        Effect.catchCause((cause) => Effect.logWarning("Life item reconcile failed", { cause })),
        Effect.forkScoped,
      );
      yield* Effect.tryPromise({ try: () => running, catch: engineError });
      return "The Temporal worker stopped.";
    }),
  );

  yield* forkParked(
    runEngine.pipe(
      Effect.catchCause((cause) =>
        Effect.succeed(
          Cause.hasInterruptsOnly(cause) ? "Interrupted." : Cause.pretty(cause).split("\n")[0],
        ),
      ),
      Effect.flatMap((message) =>
        setEngine({ state: "unavailable", address, message }).pipe(
          Effect.andThen(Effect.logInfo("Life engine unavailable", { address, message })),
        ),
      ),
      Effect.andThen(Effect.sleep(RECONNECT_DELAY)),
      Effect.forever,
    ),
  );

  return LifeItemService.of({ list, subscribeList, create, update, act, delete: remove });
});

const isWorkflowNotFound = (error: unknown) =>
  typeof error === "object" &&
  error !== null &&
  "name" in error &&
  error.name === "WorkflowNotFoundError";

/**
 * Temporal's SDK loads on first use, from disk: its worker carries a native bridge the server
 * bundle cannot inline. A server built without it keeps saving items and reports the engine
 * unavailable.
 */
let temporalModules:
  | Promise<typeof import("@temporalio/client") & typeof import("@temporalio/worker")>
  | undefined;
const loadTemporal = Effect.tryPromise({
  try: () => {
    temporalModules ??= Promise.all([
      import("@temporalio/client"),
      import("@temporalio/worker"),
    ]).then(([client, worker]) => {
      // Temporal's default logger prints every worker poll; keep the server log for warnings.
      worker.Runtime.install({ logger: new worker.DefaultLogger("WARN") });
      return { ...client, ...worker };
    });
    return temporalModules;
  },
  catch: engineError,
});

export const layer = Layer.effect(LifeItemService, make);
