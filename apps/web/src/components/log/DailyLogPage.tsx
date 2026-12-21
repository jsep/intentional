import {
  journalDayAtMinute,
  journalDayDate,
  journalDayOf,
  shiftJournalDay,
} from "@t3tools/client-runtime/journal";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { T, useGT } from "gt-react";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, NotebookPenIcon } from "lucide-react";
import { useState } from "react";

import { isElectron } from "~/env";
import { useNowMinute } from "../../hooks/useNowMinute";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import { workspaceAreaProps } from "../../lib/workspaceFocus";
import { useConnectedEnvironmentIds, usePrimaryEnvironmentId } from "../../state/environments";
import { weekStartsOn } from "../../timestampFormat";
import { Button } from "../ui/button";
import { Calendar } from "../ui/calendar";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "../ui/empty";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SidebarInset } from "../ui/sidebar";
import { WorkspacePageHeader } from "../WorkspacePageHeader";
import { DailyLog } from "./DailyLog";

export interface DailyLogSearch {
  readonly day?: string | undefined;
}

export function DailyLogPage() {
  const search = useSearch({ from: "/_chat/log" });
  const navigate = useNavigate();
  const gt = useGT();
  const locale = useFormattingLocale();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const today = journalDayAtMinute(useNowMinute());
  const day = search.day ?? today;
  const primaryEnvironmentId = usePrimaryEnvironmentId();
  const connectedIds = useConnectedEnvironmentIds();
  // The log lives on the primary server; another connected one stands in while it is away.
  const environmentId =
    primaryEnvironmentId !== null && connectedIds.includes(primaryEnvironmentId)
      ? primaryEnvironmentId
      : (connectedIds[0] ?? null);
  const goTo = (next: string) =>
    void navigate({ to: "/log", search: next === today ? {} : { day: next }, replace: true });
  const date = journalDayDate(day);

  return (
    <SidebarInset
      {...workspaceAreaProps("log", 1)}
      className="h-dvh min-h-0 overflow-hidden overscroll-y-none"
    >
      <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-background">
        <WorkspacePageHeader electron={isElectron} className="border-b">
          <h1 className="min-w-0 flex-1 truncate text-sm font-medium">
            <T>Daily Log</T>
          </h1>
          <div className="flex shrink-0 items-center gap-1">
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={gt`Previous day`}
              onClick={() => goTo(shiftJournalDay(day, -1))}
            >
              <ChevronLeftIcon />
            </Button>
            <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
              <PopoverTrigger
                render={<Button variant="outline" size="sm" aria-label={gt`Choose a day`} />}
              >
                <CalendarIcon />
                {date.toLocaleDateString(locale, {
                  calendar: "gregory",
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </PopoverTrigger>
              <PopoverPopup align="end" aria-label={gt`Choose a day`}>
                <Calendar
                  mode="single"
                  required
                  selected={date}
                  defaultMonth={date}
                  {...(weekStartsOn === undefined ? {} : { weekStartsOn })}
                  onSelect={(selected) => {
                    setCalendarOpen(false);
                    goTo(journalDayOf(selected));
                  }}
                />
              </PopoverPopup>
            </Popover>
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={gt`Next day`}
              onClick={() => goTo(shiftJournalDay(day, 1))}
            >
              <ChevronRightIcon />
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={day === today}
              onClick={() => goTo(today)}
            >
              <T context="jump to the current day">Today</T>
            </Button>
          </div>
        </WorkspacePageHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {environmentId === null ? (
            <div className="flex h-full items-center justify-center p-6">
              <Empty>
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <NotebookPenIcon />
                  </EmptyMedia>
                  <EmptyTitle>
                    <T>No environment connected</T>
                  </EmptyTitle>
                  <EmptyDescription>
                    <T>Connect an environment to open its daily log.</T>
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            </div>
          ) : (
            <DailyLog
              key={`${environmentId}:${day}`}
              environmentId={environmentId}
              day={day}
              today={today}
            />
          )}
        </div>
      </div>
    </SidebarInset>
  );
}
