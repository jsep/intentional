import { useGT } from "gt-react-native";
import { ScrollView } from "react-native";

import { Sheet } from "../../components/ui/Sheet";
import { useSheetContentBottomInset } from "../../components/ui/useBarInset";
import { DayCalendar } from "./DayCalendar";

/** Picks the day the log shows. */
export function DailyLogDaySheet(props: {
  readonly day: string;
  readonly onSelect: (day: string) => void;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const paddingBottom = useSheetContentBottomInset();
  return (
    <Sheet title={gt`Choose a day`} onClose={props.onClose}>
      <ScrollView
        className="flex-1 bg-sheet-solid"
        contentInsetAdjustmentBehavior="automatic"
        contentContainerClassName="px-5 pt-4"
        contentContainerStyle={{ paddingBottom }}
      >
        <DayCalendar
          day={props.day}
          label={gt`Choose a day`}
          onSelect={(day) => {
            props.onSelect(day);
            props.onClose();
          }}
        />
      </ScrollView>
    </Sheet>
  );
}
