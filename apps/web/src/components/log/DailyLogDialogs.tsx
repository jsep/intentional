import {
  JOURNAL_KIND_LABELS,
  JOURNAL_KINDS,
  JOURNAL_STATUS_LABELS,
  JOURNAL_STATUSES,
  journalDayDate,
  journalDayOf,
  shiftJournalDay,
} from "@t3tools/client-runtime/journal";
import { journalCommandError } from "@t3tools/client-runtime/state/journal";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  JournalEntry,
  JournalEntryKind,
  JournalEntryStatus,
} from "@t3tools/contracts/journal";
import { T, useGT, useMessages } from "gt-react";
import { useId, useState, type FormEvent, type ReactNode } from "react";

import { requestConfirmDialog } from "~/confirmDialog";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { journalEnvironment } from "../../state/journal";
import { useAtomCommand } from "../../state/use-atom-command";
import { weekStartsOn } from "../../timestampFormat";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Label } from "../ui/label";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";
import { Textarea } from "../ui/textarea";
import { toastManager } from "../ui/toast";

function Field({
  label,
  htmlFor,
  children,
}: {
  readonly label: string;
  readonly htmlFor: string;
  readonly children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
    </div>
  );
}

export function DailyLogEditDialog({
  environmentId,
  entry,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly entry: JournalEntry;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const id = useId();
  const update = useAtomCommand(journalEnvironment.update, { reportFailure: false });
  const remove = useAtomCommand(journalEnvironment.remove, { reportFailure: false });
  const [text, setText] = useState(entry.text);
  const [description, setDescription] = useState(entry.description);
  const [kind, setKind] = useState<JournalEntryKind>(entry.kind);
  const [status, setStatus] = useState<JournalEntryStatus>(entry.status);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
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
    if (failure === null) onClose();
    else setError(failure);
  };

  const deleteEntry = async () => {
    const confirmed = await requestConfirmDialog(gt`Delete this entry? This cannot be undone.`, {
      variant: "destructive",
    });
    if (confirmed !== true) return;
    setBusy(true);
    const failure = journalCommandError(
      await remove({ environmentId, input: { id: entry.id } }),
      m,
    );
    setBusy(false);
    if (failure === null) onClose();
    else setError(failure);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="max-w-lg">
        <form onSubmit={(event) => void save(event)} className="contents">
          <DialogHeader>
            <DialogTitle>
              <T>Edit entry</T>
            </DialogTitle>
          </DialogHeader>
          <DialogPanel>
            <div className="flex flex-col gap-4">
              <Field label={gt`Text`} htmlFor={`${id}-text`}>
                <Textarea
                  id={`${id}-text`}
                  value={text}
                  rows={2}
                  maxLength={5000}
                  required
                  onChange={(event) => setText(event.target.value)}
                />
              </Field>
              <Field label={gt`Notes`} htmlFor={`${id}-description`}>
                <Textarea
                  id={`${id}-description`}
                  value={description}
                  rows={4}
                  maxLength={20000}
                  onChange={(event) => setDescription(event.target.value)}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label={gt`Type`} htmlFor={`${id}-kind`}>
                  <Select
                    value={kind}
                    onValueChange={(value) => {
                      if (value !== null) setKind(value);
                    }}
                  >
                    <SelectTrigger size="sm" id={`${id}-kind`}>
                      <SelectValue>{m(JOURNAL_KIND_LABELS[kind])}</SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      {JOURNAL_KINDS.map((option) => (
                        <SelectItem key={option} value={option}>
                          {m(JOURNAL_KIND_LABELS[option])}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </Field>
                <Field label={gt`Status`} htmlFor={`${id}-status`}>
                  <Select
                    value={status}
                    onValueChange={(value) => {
                      if (value !== null) setStatus(value);
                    }}
                  >
                    <SelectTrigger size="sm" id={`${id}-status`}>
                      <SelectValue>{m(JOURNAL_STATUS_LABELS[status])}</SelectValue>
                    </SelectTrigger>
                    <SelectPopup>
                      {JOURNAL_STATUSES.map((option) => (
                        <SelectItem key={option} value={option}>
                          {m(JOURNAL_STATUS_LABELS[option])}
                        </SelectItem>
                      ))}
                    </SelectPopup>
                  </Select>
                </Field>
              </div>
              {error !== null ? (
                <p className="text-sm text-destructive" role="alert">
                  {error}
                </p>
              ) : null}
            </div>
          </DialogPanel>
          <DialogFooter>
            <Button
              type="button"
              variant="destructive-outline"
              size="sm"
              className="sm:me-auto"
              disabled={busy}
              onClick={() => void deleteEntry()}
            >
              <T>Delete</T>
            </Button>
            <DialogClose render={<Button type="button" variant="outline" size="sm" />}>
              <T>Cancel</T>
            </DialogClose>
            <Button type="submit" size="sm" disabled={busy}>
              <T>Save changes</T>
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

export function DailyLogMoveDialog({
  environmentId,
  entry,
  onClose,
}: {
  readonly environmentId: EnvironmentId;
  readonly entry: JournalEntry;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const locale = useFormattingLocale();
  const update = useAtomCommand(journalEnvironment.update, { reportFailure: false });
  const [target, setTarget] = useState(() => shiftJournalDay(entry.day, 1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const targetDate = journalDayDate(target);

  const move = async () => {
    if (target === entry.day) {
      setError(gt`Choose a different date.`);
      return;
    }
    setBusy(true);
    const failure = journalCommandError(
      await update({ environmentId, input: { id: entry.id, day: target } }),
      m,
    );
    setBusy(false);
    if (failure !== null) {
      setError(failure);
      return;
    }
    const date = targetDate.toLocaleDateString(locale, {
      calendar: "gregory",
      month: "long",
      day: "numeric",
      year: "numeric",
    });
    toastManager.add({ type: "success", title: gt`Task moved to ${{ date }}.` });
    onClose();
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogPopup className="max-w-sm">
        <DialogHeader>
          <DialogTitle>
            <T>Move task</T>
          </DialogTitle>
          <DialogDescription className="break-words">{entry.text}</DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <div className="flex flex-col items-center gap-2">
            <Calendar
              mode="single"
              required
              selected={targetDate}
              defaultMonth={targetDate}
              {...(weekStartsOn === undefined ? {} : { weekStartsOn })}
              onSelect={(selected) => {
                setTarget(journalDayOf(selected));
                setError(null);
              }}
            />
            {error !== null ? (
              <p className="text-sm text-destructive" role="alert">
                {error}
              </p>
            ) : null}
          </div>
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" size="sm" />}>
            <T>Cancel</T>
          </DialogClose>
          <Button size="sm" disabled={busy} onClick={() => void move()}>
            <T>Move task</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
