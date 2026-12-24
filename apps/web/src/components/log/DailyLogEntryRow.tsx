import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { journalEntryBullet } from "@t3tools/client-runtime/journal";
import { journalCommandError } from "@t3tools/client-runtime/state/journal";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { JournalEntry } from "@t3tools/contracts/journal";
import { T, useGT, useMessages } from "gt-react";
import { GripVerticalIcon } from "lucide-react";
import { useState, type KeyboardEvent } from "react";

import { cn } from "~/lib/utils";
import { journalEnvironment } from "../../state/journal";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Textarea } from "../ui/textarea";

export function DailyLogEntryRow({
  environmentId,
  entry,
  onMove,
  onEdit,
  onMoveDay,
  onError,
}: {
  readonly environmentId: EnvironmentId;
  readonly entry: JournalEntry;
  readonly onMove: (direction: -1 | 1) => void;
  readonly onEdit: () => void;
  readonly onMoveDay: () => void;
  readonly onError: (message: string | null) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const update = useAtomCommand(journalEnvironment.update, { reportFailure: false });
  const [toggling, setToggling] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const { listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id: entry.id });
  const done = entry.status === "done";
  const text = entry.text;

  const toggle = async () => {
    setToggling(true);
    onError(null);
    const error = journalCommandError(
      await update({
        environmentId,
        input: { id: entry.id, status: done ? "open" : "done" },
      }),
      m,
    );
    setToggling(false);
    if (error !== null) onError(error);
  };

  const cancelEdit = () => {
    setDraft(null);
    setEditError(null);
  };

  const saveEdit = async () => {
    if (draft === null || saving) return;
    const value = draft.trim();
    if (value === "") {
      setEditError(gt`Add some text before saving.`);
      return;
    }
    if (value === entry.text) {
      cancelEdit();
      return;
    }
    setSaving(true);
    const error = journalCommandError(
      await update({ environmentId, input: { id: entry.id, text: value } }),
      m,
    );
    setSaving(false);
    if (error === null) cancelEdit();
    else setEditError(error);
  };

  const handleEditorKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape" && !saving) {
      event.preventDefault();
      event.stopPropagation();
      cancelEdit();
    } else if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void saveEdit();
    }
  };

  const handleHandleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
    event.preventDefault();
    onMove(event.key === "ArrowUp" ? -1 : 1);
  };

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "group flex items-start gap-2 py-2",
        isDragging && "relative z-10 rounded-md bg-background shadow-md",
      )}
    >
      <SharedTooltipTrigger
        render={
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...listeners}
            onKeyDown={handleHandleKeyDown}
            aria-label={gt`Reorder ${{ text }}`}
            aria-keyshortcuts="Alt+ArrowUp Alt+ArrowDown"
            className="mt-0.5 flex size-6 shrink-0 cursor-grab touch-none items-center justify-center rounded text-muted-foreground/50 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring active:cursor-grabbing"
          />
        }
        label={<T>Drag to reorder · Alt + ↑ / ↓</T>}
      >
        <GripVerticalIcon className="size-3.5" />
      </SharedTooltipTrigger>
      <button
        type="button"
        disabled={toggling}
        onClick={() => void toggle()}
        aria-label={done ? gt`Reopen: ${{ text }}` : gt`Mark complete: ${{ text }}`}
        className="mt-0.5 flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-base leading-none text-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-64"
      >
        {journalEntryBullet(entry)}
      </button>
      <div className="min-w-0 flex-1 pt-0.5">
        {draft === null ? (
          <button
            type="button"
            onClick={() => setDraft(entry.text)}
            aria-label={gt`Quick edit: ${{ text }}`}
            className={cn(
              "w-full cursor-text whitespace-pre-wrap break-words rounded-sm text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              done && "text-muted-foreground",
              entry.status === "canceled" && "text-muted-foreground line-through",
            )}
          >
            {entry.text}
          </button>
        ) : (
          <div className="flex flex-col gap-1.5">
            <Textarea
              autoFocus
              value={draft}
              maxLength={5000}
              rows={Math.min(8, Math.max(2, draft.split("\n").length))}
              disabled={saving}
              aria-label={gt`Edit log text`}
              aria-invalid={editError !== null}
              onChange={(event) => {
                setDraft(event.target.value);
                setEditError(null);
              }}
              onKeyDown={handleEditorKeyDown}
              onFocus={(event) =>
                event.target.setSelectionRange(event.target.value.length, event.target.value.length)
              }
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button size="xs" disabled={saving} onClick={() => void saveEdit()}>
                <T>Save</T>
              </Button>
              <Button size="xs" variant="ghost" disabled={saving} onClick={cancelEdit}>
                <T>Cancel</T>
              </Button>
              <span className="text-2xs text-muted-foreground">
                <T>Enter saves · Shift + Enter new line · Esc cancels</T>
              </span>
            </div>
            {editError !== null ? (
              <p className="text-xs text-destructive" role="alert">
                {editError}
              </p>
            ) : null}
          </div>
        )}
        {entry.description !== "" && draft === null ? (
          <p className="mt-0.5 whitespace-pre-wrap break-words text-xs text-muted-foreground">
            {entry.description}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {entry.kind === "task" ? (
          <Button
            size="xs"
            variant="ghost-muted"
            aria-label={gt`Move task: ${{ text }}`}
            onClick={onMoveDay}
          >
            <T context="verb, moves a task to another day">Move</T>
          </Button>
        ) : null}
        <Button size="xs" variant="ghost-muted" aria-label={gt`Edit: ${{ text }}`} onClick={onEdit}>
          <T context="verb, edits a log entry">Edit</T>
        </Button>
      </div>
    </li>
  );
}
