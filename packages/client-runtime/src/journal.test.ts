// oxlint-disable effecttsgo/global-date -- compares against the local calendar.
import { describe, expect, it } from "vite-plus/test";

import {
  isJournalDay,
  journalDayAtMinute,
  journalDayOf,
  journalEntryBullet,
  journalEnvironmentId,
  moveJournalEntryId,
  orderJournalEntries,
  shiftJournalDay,
} from "./journal.ts";

describe("journal days", () => {
  it("steps across month and year ends", () => {
    expect(shiftJournalDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftJournalDay("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("reads a UTC minute tick as the local day", () => {
    expect(journalDayAtMinute("2026-12-21T23:30")).toBe(
      journalDayOf(new Date(Date.UTC(2026, 11, 21, 23, 30))),
    );
  });

  it("accepts only real calendar days", () => {
    expect(isJournalDay("2028-02-29")).toBe(true);
    expect(isJournalDay("2026-02-31")).toBe(false);
    expect(isJournalDay("2026-2-3")).toBe(false);
  });
});

describe("journal entries", () => {
  it("marks done entries with a cross whatever their kind", () => {
    expect(journalEntryBullet({ kind: "event", status: "open" })).toBe("○");
    expect(journalEntryBullet({ kind: "event", status: "done" })).toBe("×");
    expect(journalEntryBullet({ kind: "note", status: "canceled" })).toBe("–");
  });

  it("moves an entry one place and stops at the ends", () => {
    expect(moveJournalEntryId(["a", "b", "c"], "b", -1)).toEqual(["b", "a", "c"]);
    expect(moveJournalEntryId(["a", "b", "c"], "c", 1)).toBeNull();
  });

  it("keeps entries a pending order does not name after the ordered ones", () => {
    const entries = [{ id: "a" }, { id: "b" }, { id: "new" }];
    expect(orderJournalEntries(entries, ["b", "a", "gone"]).map((entry) => entry.id)).toEqual([
      "b",
      "a",
      "new",
    ]);
  });
});

describe("journal environment", () => {
  it("follows the preferred environment only while it is connected", () => {
    expect(journalEnvironmentId("b", ["a", "b"])).toBe("b");
    expect(journalEnvironmentId("c", ["a", "b"])).toBe("a");
    expect(journalEnvironmentId(null, [])).toBeNull();
  });
});
