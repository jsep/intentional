import {
  JOURNAL_KIND_LABELS,
  JOURNAL_KINDS,
  journalEntryBullet,
} from "@t3tools/client-runtime/journal";
import { journalCommandError } from "@t3tools/client-runtime/state/journal";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { JournalEntryKind } from "@t3tools/contracts/journal";
import { T, useGT, useMessages } from "gt-react";
import { useState, type FormEvent } from "react";

import { journalEnvironment } from "../../state/journal";
import { useAtomCommand } from "../../state/use-atom-command";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "../ui/select";

export function DailyLogAddForm({
  environmentId,
  day,
}: {
  readonly environmentId: EnvironmentId;
  readonly day: string;
}) {
  const gt = useGT();
  const m = useMessages();
  const create = useAtomCommand(journalEnvironment.create, { reportFailure: false });
  const [kind, setKind] = useState<JournalEntryKind>("task");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = text.trim();
    if (value === "" || busy) return;
    setBusy(true);
    setError(null);
    const failure = journalCommandError(
      await create({ environmentId, input: { day, text: value, kind } }),
      m,
    );
    setBusy(false);
    if (failure === null) setText("");
    else setError(failure);
  };

  const label = (option: JournalEntryKind) =>
    `${journalEntryBullet({ kind: option, status: "open" })} ${m(JOURNAL_KIND_LABELS[option])}`;

  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-1.5">
      <div className="flex items-center gap-2">
        <Select
          value={kind}
          onValueChange={(value) => {
            if (value !== null) setKind(value);
          }}
        >
          <SelectTrigger size="sm" className="w-28 shrink-0" aria-label={gt`Entry type`}>
            <SelectValue>{label(kind)}</SelectValue>
          </SelectTrigger>
          <SelectPopup>
            {JOURNAL_KINDS.map((option) => (
              <SelectItem key={option} value={option}>
                {label(option)}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
        <Input
          size="sm"
          value={text}
          maxLength={5000}
          placeholder={gt`What needs doing? What happened? What's on your mind?`}
          aria-label={gt`New log entry`}
          aria-invalid={error !== null}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
        />
        <Button type="submit" size="sm" disabled={busy || text.trim() === ""}>
          <T>Add to log</T>
        </Button>
      </div>
      {error !== null ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </form>
  );
}
