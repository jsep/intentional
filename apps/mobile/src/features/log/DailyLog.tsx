import {
  JOURNAL_KIND_LABELS,
  JOURNAL_KINDS,
  journalDayDate,
  journalEntryBullet,
  moveJournalEntryId,
  orderJournalEntries,
} from "@t3tools/client-runtime/journal";
import { dragDropIndex, dragRowShift, moveListItem } from "@t3tools/client-runtime/list-reorder";
import { journalCommandError } from "@t3tools/client-runtime/state/journal";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { JournalDayView, JournalEntry, JournalEntryKind } from "@t3tools/contracts/journal";
import type { JournalEntryId } from "@t3tools/contracts/baseSchemas";
import { msg, useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { View } from "react-native";

import { AppActivityIndicator } from "../../components/ui/AppActivityIndicator";
import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { IconButton } from "../../components/ui/IconButton";
import { SegmentedControl } from "../../components/ui/SegmentedControl";
import { useFormattingLocale } from "../../i18n/formattingLocale";
import { journalEnvironment } from "../../state/journal";
import { useEnvironmentQuery } from "../../state/query";
import { useAtomCommand } from "../../state/use-atom-command";
import { DailyLogEditSheet } from "./DailyLogEditSheet";
import { DailyLogEntryRow } from "./DailyLogEntryRow";

interface PendingOrder {
  /** The view the order was made against; a newer view from the server replaces it. */
  readonly view: JournalDayView;
  readonly ids: readonly JournalEntryId[];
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

/** One day's entries, water count and composer, read live from `environmentId`. */
export function DailyLog(props: {
  readonly environmentId: EnvironmentId;
  readonly day: string;
  readonly today: string;
  readonly onMoved: (day: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();
  const { environmentId, day } = props;
  const query = useEnvironmentQuery(journalEnvironment.day({ environmentId, input: { day } }));
  const quiet = { reportFailure: false };
  const reorder = useAtomCommand(journalEnvironment.reorder, quiet);
  const adjustWater = useAtomCommand(journalEnvironment.adjustWater, quiet);
  const [pending, setPending] = useState<PendingOrder | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [waterBusy, setWaterBusy] = useState(false);
  const [editing, setEditing] = useState<JournalEntry | null>(null);
  const [drag, setDrag] = useState<{
    readonly id: JournalEntryId;
    readonly translation: number;
  } | null>(null);
  const [heights, setHeights] = useState<ReadonlyMap<JournalEntryId, number>>(() => new Map());
  // Remounts the rows on a drop, so the new order and the cleared offsets land together.
  const [drops, setDrops] = useState(0);

  const view = query.data;
  const heading = journalDayDate(day).toLocaleDateString(locale, {
    calendar: "gregory",
    weekday: "long",
    month: "long",
    day: "numeric",
    ...(day.slice(0, 4) === props.today.slice(0, 4) ? {} : { year: "numeric" }),
  });
  const entries =
    view === null
      ? []
      : pending !== null && pending.view === view
        ? orderJournalEntries(view.entries, pending.ids)
        : view.entries;
  const ids = entries.map((entry) => entry.id);
  const rowHeights = ids.map((id) => heights.get(id) ?? 0);
  const dragFrom = drag === null ? -1 : ids.indexOf(drag.id);
  const dragTo = drag === null ? -1 : dragDropIndex(rowHeights, dragFrom, drag.translation);
  const liftedHeight = drag === null ? 0 : (heights.get(drag.id) ?? 0);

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
    <View className="gap-4">
      <View className="flex-row flex-wrap items-center justify-between gap-3">
        <View className="min-w-0 flex-1 flex-row flex-wrap gap-x-3" accessibilityElementsHidden>
          {LEGEND.map((item) => (
            <Text key={item.glyph} textRole="label" className="text-foreground-muted">
              {item.glyph} {m(item.label)}
            </Text>
          ))}
        </View>
        <View
          className="flex-row items-center rounded-full border border-border-subtle pl-3"
          accessibilityLabel={gt`Water`}
        >
          <Text textRole="label" className="text-foreground-muted">
            {gt`Water`}
          </Text>
          <IconButton
            icon="minus"
            accessibilityLabel={gt`One less glass of water`}
            disabled={view === null || view.water === 0 || waterBusy}
            onPress={() => void changeWater(-1)}
          />
          <Text
            textRole="body"
            className="min-w-6 text-center font-t3-medium tabular-nums"
            accessibilityLiveRegion="polite"
          >
            {view === null ? "–" : String(view.water)}
          </Text>
          <IconButton
            icon="plus"
            accessibilityLabel={gt`One more glass of water`}
            disabled={view === null || waterBusy}
            onPress={() => void changeWater(1)}
          />
        </View>
      </View>

      {view === null ? (
        query.error !== null ? (
          <View className="items-start gap-2">
            <Text accessibilityRole="alert" className="text-sm text-danger-foreground">
              {query.error}
            </Text>
            <Button size="compact" label={gt`Retry`} onPress={query.refresh} />
          </View>
        ) : (
          <View className="flex-row items-center gap-2 py-6" accessibilityRole="progressbar">
            <AppActivityIndicator colorClassName="accent-foreground-muted" />
            <Text className="text-sm text-foreground-muted">{gt`Loading the log…`}</Text>
          </View>
        )
      ) : (
        <>
          {entries.length === 0 ? (
            <Text textRole="footnote" className="py-6 text-center text-foreground-muted">
              {gt`A fresh page. Add your first task, event, or note.`}
            </Text>
          ) : (
            <View accessibilityLabel={gt`Entries for ${{ heading }}`}>
              {entries.map((entry, index) => (
                <DailyLogEntryRow
                  key={`${entry.id}:${drops}`}
                  environmentId={environmentId}
                  entry={entry}
                  position={index + 1}
                  count={entries.length}
                  offset={
                    index === dragFrom
                      ? (drag?.translation ?? 0)
                      : dragRowShift(index, dragFrom, dragTo, liftedHeight)
                  }
                  lifted={index === dragFrom}
                  onHeight={(height) =>
                    setHeights((current) =>
                      current.get(entry.id) === height
                        ? current
                        : new Map(current).set(entry.id, height),
                    )
                  }
                  onDragStart={() => setDrag({ id: entry.id, translation: 0 })}
                  onDragMove={(translation) => setDrag({ id: entry.id, translation })}
                  onDragEnd={(translation, cancelled) => {
                    setDrag(null);
                    setDrops((count) => count + 1);
                    if (cancelled) return;
                    const to = dragDropIndex(rowHeights, index, translation);
                    if (to !== index) void saveOrder(moveListItem(ids, index, to));
                  }}
                  onStep={(direction) => {
                    const next = moveJournalEntryId(ids, entry.id, direction === "up" ? -1 : 1);
                    if (next !== null) void saveOrder(next);
                  }}
                  onEdit={() => setEditing(entry)}
                  onError={setMessage}
                />
              ))}
            </View>
          )}
          {message !== null ? (
            <Text accessibilityRole="alert" className="text-sm text-danger-foreground">
              {message}
            </Text>
          ) : null}
          <DailyLogComposer environmentId={environmentId} day={day} />
        </>
      )}

      {editing !== null ? (
        <DailyLogEditSheet
          environmentId={environmentId}
          entry={editing}
          onMoved={props.onMoved}
          onClose={() => setEditing(null)}
        />
      ) : null}
    </View>
  );
}

function DailyLogComposer(props: { readonly environmentId: EnvironmentId; readonly day: string }) {
  const gt = useGT();
  const m = useMessages();
  const create = useAtomCommand(journalEnvironment.create, { reportFailure: false });
  const [kind, setKind] = useState<JournalEntryKind>("task");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    const value = text.trim();
    if (value === "" || busy) return;
    setBusy(true);
    setError(null);
    const failure = journalCommandError(
      await create({
        environmentId: props.environmentId,
        input: { day: props.day, text: value, kind },
      }),
      m,
    );
    setBusy(false);
    if (failure === null) setText("");
    else setError(failure);
  };

  return (
    <View className="gap-2">
      <SegmentedControl
        size="compact"
        options={JOURNAL_KINDS.map((option) => ({
          value: option,
          label: `${journalEntryBullet({ kind: option, status: "open" })} ${m(JOURNAL_KIND_LABELS[option])}`,
          accessibilityLabel: m(JOURNAL_KIND_LABELS[option]),
        }))}
        selected={kind}
        onSelect={setKind}
      />
      <View className="flex-row items-center gap-2">
        <AppTextInput
          value={text}
          maxLength={5000}
          editable={!busy}
          placeholder={gt`What needs doing? What happened? What's on your mind?`}
          accessibilityLabel={gt`New log entry`}
          returnKeyType="done"
          submitBehavior="submit"
          className="flex-1"
          onChangeText={(value) => {
            setText(value);
            setError(null);
          }}
          onSubmitEditing={() => void submit()}
        />
        <IconButton
          icon="plus"
          variant="primary"
          accessibilityLabel={gt`Add to log`}
          disabled={busy || text.trim() === ""}
          onPress={() => void submit()}
        />
      </View>
      {error !== null ? (
        <Text accessibilityRole="alert" className="text-sm text-danger-foreground">
          {error}
        </Text>
      ) : null}
    </View>
  );
}
