import {
  DndContext,
  type DragEndEvent,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { restrictToParentElement, restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import {
  JOURNAL_KIND_LABELS,
  journalDayDate,
  journalEntryBullet,
  moveJournalEntryId,
  orderJournalEntries,
} from "@t3tools/client-runtime/journal";
import { journalCommandError } from "@t3tools/client-runtime/state/journal";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { JournalDayView, JournalEntry } from "@t3tools/contracts/journal";
import type { JournalEntryId } from "@t3tools/contracts/baseSchemas";
import { msg, T, useGT, useMessages } from "gt-react";
import { MinusIcon, PlusIcon } from "lucide-react";
import { useState } from "react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { journalEnvironment } from "../../state/journal";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { DailyLogAddForm } from "./DailyLogAddForm";
import { DailyLogEditDialog, DailyLogMoveDialog } from "./DailyLogDialogs";
import { DailyLogEntryRow } from "./DailyLogEntryRow";

interface PendingOrder {
  /** The view the order was made against; a newer view from the server replaces it. */
  readonly view: JournalDayView;
  readonly ids: readonly JournalEntryId[];
}

type OpenDialog =
  | { readonly kind: "edit"; readonly entry: JournalEntry }
  | { readonly kind: "move"; readonly entry: JournalEntry };

export function DailyLog({
  environmentId,
  day,
  today,
}: {
  readonly environmentId: EnvironmentId;
  readonly day: string;
  readonly today: string;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();
  const query = useEnvironmentQuery(journalEnvironment.day({ environmentId, input: { day } }));
  const reorder = useAtomCommand(journalEnvironment.reorder, { reportFailure: false });
  const adjustWater = useAtomCommand(journalEnvironment.adjustWater, { reportFailure: false });
  const [pending, setPending] = useState<PendingOrder | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [waterBusy, setWaterBusy] = useState(false);
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const view = query.data;
  const date = journalDayDate(day);
  const heading = date.toLocaleDateString(locale, {
    calendar: "gregory",
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(day.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" }),
  });

  const entries =
    view === null
      ? []
      : pending !== null && pending.view === view
        ? orderJournalEntries(view.entries, pending.ids)
        : view.entries;
  const ids = entries.map((entry) => entry.id);

  const saveOrder = async (next: readonly JournalEntryId[]) => {
    if (view === null) return;
    setPending({ view, ids: next });
    setMessage(null);
    const error = journalCommandError(
      await reorder({ environmentId, input: { day, ids: [...next] } }),
      m,
    );
    if (error !== null) {
      setPending(null);
      setMessage(gt`Could not save the order. ${{ error }}`);
    }
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (over === null || active.id === over.id) return;
    const from = ids.indexOf(active.id as JournalEntryId);
    const to = ids.indexOf(over.id as JournalEntryId);
    if (from < 0 || to < 0) return;
    void saveOrder(arrayMove(ids, from, to));
  };

  const moveByKeyboard = (id: JournalEntryId, direction: -1 | 1) => {
    const next = moveJournalEntryId(ids, id, direction);
    if (next !== null) void saveOrder(next);
  };

  const changeWater = async (delta: -1 | 1) => {
    setWaterBusy(true);
    setMessage(null);
    const error = journalCommandError(
      await adjustWater({ environmentId, input: { day, delta } }),
      m,
    );
    setWaterBusy(false);
    if (error !== null) setMessage(gt`Could not save water. ${{ error }}`);
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2 text-2xl font-semibold tracking-tight">
            <span className="truncate">{heading}</span>
            {day === today ? (
              <Badge variant="outline">
                <T context="the current day">Today</T>
              </Badge>
            ) : null}
          </h2>
          <p className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted-foreground" aria-hidden>
            {LEGEND.map((item) => (
              <span key={item.glyph}>
                {item.glyph} {m(item.label)}
              </span>
            ))}
          </p>
        </div>
        <div
          className="flex items-center gap-1.5 rounded-lg border px-2 py-1"
          role="group"
          aria-label={gt`Water`}
        >
          <span className="px-1 text-xs text-muted-foreground">
            <T>Water</T>
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={gt`One less glass of water`}
            disabled={view === null || view.water === 0 || waterBusy}
            onClick={() => void changeWater(-1)}
          >
            <MinusIcon />
          </Button>
          <span className="min-w-6 text-center text-sm font-medium tabular-nums" aria-live="polite">
            {view?.water ?? "–"}
          </span>
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label={gt`One more glass of water`}
            disabled={view === null || waterBusy}
            onClick={() => void changeWater(1)}
          >
            <PlusIcon />
          </Button>
        </div>
      </div>

      {view === null ? (
        query.error !== null ? (
          <div className="flex flex-col items-start gap-2 text-sm">
            <p className="text-destructive" role="alert">
              {query.error}
            </p>
            <Button variant="outline" size="sm" onClick={query.refresh}>
              <T>Retry</T>
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground" role="status">
            <T>Loading the log…</T>
          </p>
        )
      ) : (
        <>
          {entries.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              <T>A fresh page. Add your first task, event, or note.</T>
            </p>
          ) : (
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              modifiers={[restrictToVerticalAxis, restrictToParentElement]}
              onDragEnd={handleDragEnd}
            >
              <SortableContext items={ids} strategy={verticalListSortingStrategy}>
                <ol
                  className="divide-y divide-border/60"
                  aria-label={gt`Entries for ${{ heading }}`}
                >
                  {entries.map((entry) => (
                    <DailyLogEntryRow
                      key={entry.id}
                      environmentId={environmentId}
                      entry={entry}
                      onMove={(direction) => moveByKeyboard(entry.id, direction)}
                      onEdit={() => setDialog({ kind: "edit", entry })}
                      onMoveDay={() => setDialog({ kind: "move", entry })}
                      onError={setMessage}
                    />
                  ))}
                </ol>
              </SortableContext>
            </DndContext>
          )}
          {message !== null ? (
            <p className="text-sm text-destructive" role="alert">
              {message}
            </p>
          ) : null}
          <DailyLogAddForm environmentId={environmentId} day={day} />
        </>
      )}

      {dialog?.kind === "edit" ? (
        <DailyLogEditDialog
          environmentId={environmentId}
          entry={dialog.entry}
          onClose={() => setDialog(null)}
        />
      ) : dialog?.kind === "move" ? (
        <DailyLogMoveDialog
          environmentId={environmentId}
          entry={dialog.entry}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}

const LEGEND = [
  { glyph: journalEntryBullet({ kind: "task", status: "open" }), label: JOURNAL_KIND_LABELS.task },
  {
    glyph: journalEntryBullet({ kind: "task", status: "done" }),
    label: msg({ context: "daily log legend for a finished entry" })`Complete`,
  },
  {
    glyph: journalEntryBullet({ kind: "event", status: "open" }),
    label: JOURNAL_KIND_LABELS.event,
  },
  { glyph: journalEntryBullet({ kind: "note", status: "open" }), label: JOURNAL_KIND_LABELS.note },
];
