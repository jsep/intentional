import { isJournalDay } from "@t3tools/client-runtime/journal";
import { createFileRoute } from "@tanstack/react-router";

import { DailyLogPage, type DailyLogSearch } from "../components/log/DailyLogPage";

export const Route = createFileRoute("/_chat/log")({
  validateSearch: (raw: Record<string, unknown>): DailyLogSearch => ({
    day: isJournalDay(raw.day) ? raw.day : undefined,
  }),
  component: DailyLogPage,
});
