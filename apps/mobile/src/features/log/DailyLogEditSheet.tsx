import {
  JOURNAL_KIND_LABELS,
  JOURNAL_KINDS,
  JOURNAL_STATUS_LABELS,
  JOURNAL_STATUSES,
  journalDayDate,
  shiftJournalDay,
} from "@t3tools/client-runtime/journal";
import { journalCommandError } from "@t3tools/client-runtime/state/journal";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  JournalEntry,
  JournalEntryKind,
  JournalEntryStatus,
} from "@t3tools/contracts/journal";
import { useGT, useMessages } from "gt-react-native";
import { useState, type ReactNode } from "react";
import { Keyboard, ScrollView, View } from "react-native";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import * as Dialog from "../../components/ui/Dialog";
import { ListActionRow } from "../../components/ui/ListActionRow";
import { ListChoiceRow } from "../../components/ui/ListChoiceRow";
import { ListInputRow } from "../../components/ui/ListInputRow";
import { ListSection } from "../../components/ui/ListSection";
import { Sheet } from "../../components/ui/Sheet";
import { useSheetContentBottomInset } from "../../components/ui/useBarInset";
import { useFormattingLocale } from "../../i18n/formattingLocale";
import { journalEnvironment } from "../../state/journal";
import { useAtomCommand } from "../../state/use-atom-command";
import { DayCalendar } from "./DayCalendar";

/** Edits an entry's text, notes, kind and status; deletes it; moves a task to another day. */
export function DailyLogEditSheet(props: {
  readonly environmentId: EnvironmentId;
  readonly entry: JournalEntry;
  readonly onMoved: (day: string) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { environmentId, entry } = props;
  const quiet = { reportFailure: false };
  const update = useAtomCommand(journalEnvironment.update, quiet);
  const remove = useAtomCommand(journalEnvironment.remove, quiet);
  const [text, setText] = useState(entry.text);
  const [description, setDescription] = useState(entry.description);
  const [kind, setKind] = useState<JournalEntryKind>(entry.kind);
  const [status, setStatus] = useState<JournalEntryStatus>(entry.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [moving, setMoving] = useState(false);

  const save = async () => {
    Keyboard.dismiss();
    const value = text.trim();
    if (value === "") {
      setError(gt`Add some text before saving.`);
      return;
    }
    setBusy(true);
    const failure = journalCommandError(
      await update({
        environmentId,
        input: { id: entry.id, text: value, description, kind, status },
      }),
      m,
    );
    setBusy(false);
    if (failure === null) props.onClose();
    else setError(failure);
  };

  const deleteEntry = async () => {
    setBusy(true);
    const failure = journalCommandError(
      await remove({ environmentId, input: { id: entry.id } }),
      m,
    );
    setBusy(false);
    if (failure === null) props.onClose();
    else setError(failure);
  };

  const confirmDelete = () =>
    void Dialog.confirm({
      title: gt`Delete this entry? This cannot be undone.`,
      confirmText: gt`Delete`,
      destructive: true,
      onConfirm: () => void deleteEntry(),
    });

  return (
    <Sheet
      title={gt`Edit entry`}
      fullHeight
      dismissDisabled={busy}
      confirm={{ label: gt`Save`, loading: busy, onPress: () => void save() }}
      onClose={props.onClose}
      pages={
        moving
          ? [
              {
                key: "move",
                title: gt`Move task`,
                onBack: () => setMoving(false),
                children: (
                  <MoveTaskPage
                    environmentId={environmentId}
                    entry={entry}
                    onMoved={(day) => {
                      props.onMoved(day);
                      props.onClose();
                    }}
                  />
                ),
              },
            ]
          : undefined
      }
    >
      <SheetForm>
        <ListSection separated problem={error ?? undefined}>
          <ListInputRow
            label={gt`Text`}
            value={text}
            multiline
            disabled={busy}
            onChangeText={(value) => {
              setText(value);
              setError(null);
            }}
          />
        </ListSection>
        <ListSection title={gt`Notes`}>
          <ListInputRow
            accessibilityLabel={gt`Notes`}
            value={description}
            multiline
            disabled={busy}
            onChangeText={setDescription}
          />
        </ListSection>
        <ListSection title={gt`Type`} separated>
          {JOURNAL_KINDS.map((option) => (
            <ListChoiceRow
              key={option}
              label={m(JOURNAL_KIND_LABELS[option])}
              selected={kind === option}
              disabled={busy}
              onPress={() => setKind(option)}
            />
          ))}
        </ListSection>
        <ListSection title={gt`Status`} separated>
          {JOURNAL_STATUSES.map((option) => (
            <ListChoiceRow
              key={option}
              label={m(JOURNAL_STATUS_LABELS[option])}
              selected={status === option}
              disabled={busy}
              onPress={() => setStatus(option)}
            />
          ))}
        </ListSection>
        <ListSection separated>
          {entry.kind === "task" ? (
            <ListActionRow
              icon="calendar"
              label={gt`Move to another day`}
              disabled={busy}
              onPress={() => {
                Keyboard.dismiss();
                setMoving(true);
              }}
            />
          ) : null}
          <ListActionRow
            icon="trash"
            tone="danger"
            label={gt`Delete entry`}
            disabled={busy}
            onPress={confirmDelete}
          />
        </ListSection>
      </SheetForm>
    </Sheet>
  );
}

function MoveTaskPage(props: {
  readonly environmentId: EnvironmentId;
  readonly entry: JournalEntry;
  readonly onMoved: (day: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();
  const update = useAtomCommand(journalEnvironment.update, { reportFailure: false });
  const [target, setTarget] = useState(() => shiftJournalDay(props.entry.day, 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const date = journalDayDate(target).toLocaleDateString(locale, {
    calendar: "gregory",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const move = async () => {
    if (target === props.entry.day) {
      setError(gt`Choose a different date.`);
      return;
    }
    setBusy(true);
    const failure = journalCommandError(
      await update({
        environmentId: props.environmentId,
        input: { id: props.entry.id, day: target },
      }),
      m,
    );
    setBusy(false);
    if (failure === null) props.onMoved(target);
    else setError(failure);
  };

  return (
    <SheetForm>
      <Text className="px-2 text-sm text-foreground-muted">{props.entry.text}</Text>
      <DayCalendar
        day={target}
        label={gt`Move to`}
        onSelect={(day) => {
          setTarget(day);
          setError(null);
        }}
      />
      {error !== null ? (
        <Text accessibilityRole="alert" className="px-2 text-sm text-danger-foreground">
          {error}
        </Text>
      ) : null}
      <View className="items-center">
        <Button
          tone="primary"
          label={gt`Move to ${{ date }}`}
          loading={busy}
          onPress={() => void move()}
        />
      </View>
    </SheetForm>
  );
}

function SheetForm(props: { readonly children: ReactNode }) {
  const paddingBottom = useSheetContentBottomInset();
  return (
    <ScrollView
      className="flex-1 bg-sheet-solid"
      contentInsetAdjustmentBehavior="automatic"
      automaticallyAdjustKeyboardInsets
      contentContainerClassName="gap-6 px-5 pt-4"
      contentContainerStyle={{ paddingBottom }}
      keyboardShouldPersistTaps="handled"
    >
      {props.children}
    </ScrollView>
  );
}
