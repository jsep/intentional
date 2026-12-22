import { DateTimePicker } from "@expo/ui/jetpack-compose";
import { useState } from "react";

import { NativeThemeHost } from "../../components/ui/NativeThemeHost";
import { useControlTheme } from "../../components/ui/useControlTheme";
import type { DayCalendarProps } from "./DayCalendar.types";

/** A month calendar for picking one day. */
export function DayCalendar(props: DayCalendarProps) {
  const { colors } = useControlTheme();
  // Compose calendars exchange days as UTC midnights. Changing it resets the picker, so it is
  // read once; the parent remounts this to show another day.
  const [initialDate] = useState(() => `${props.day}T00:00:00.000Z`);
  return (
    <NativeThemeHost matchContents={{ vertical: true }} style={{ width: "100%" }}>
      <DateTimePicker
        initialDate={initialDate}
        displayedComponents="date"
        showVariantToggle={false}
        elementColors={{
          containerColor: colors["--color-sheet-solid"],
          titleContentColor: colors["--color-foreground-secondary"],
          headlineContentColor: colors["--color-foreground"],
          weekdayContentColor: colors["--color-foreground-secondary"],
          subheadContentColor: colors["--color-foreground"],
          navigationContentColor: colors["--color-foreground"],
          yearContentColor: colors["--color-foreground"],
          dayContentColor: colors["--color-foreground"],
          currentYearContentColor: colors["--color-primary"],
          selectedYearContainerColor: colors["--color-primary"],
          selectedYearContentColor: colors["--color-primary-foreground"],
          selectedDayContainerColor: colors["--color-primary"],
          selectedDayContentColor: colors["--color-primary-foreground"],
          todayContentColor: colors["--color-primary"],
          todayDateBorderColor: colors["--color-primary"],
          dividerColor: colors["--color-border"],
        }}
        // Null marks incomplete input.
        onDateSelected={(date) => {
          if (date) props.onSelect(date.toISOString().slice(0, 10));
        }}
      />
    </NativeThemeHost>
  );
}
