import { DatePicker } from "@expo/ui/swift-ui";
import { datePickerStyle, labelsHidden, tint } from "@expo/ui/swift-ui/modifiers";
import { journalDayDate, journalDayOf } from "@t3tools/client-runtime/journal";

import { NativeThemeHost } from "../../components/ui/NativeThemeHost";
import { useControlTheme } from "../../components/ui/useControlTheme";
import type { DayCalendarProps } from "./DayCalendar.types";

/** A month calendar for picking one day. */
export function DayCalendar(props: DayCalendarProps) {
  const { colors } = useControlTheme();
  return (
    <NativeThemeHost matchContents={{ vertical: true }} style={{ width: "100%" }}>
      <DatePicker
        title={props.label}
        selection={journalDayDate(props.day)}
        displayedComponents={["date"]}
        onDateChange={(date) => props.onSelect(journalDayOf(date))}
        modifiers={[datePickerStyle("graphical"), labelsHidden(), tint(colors["--color-primary"])]}
      />
    </NativeThemeHost>
  );
}
