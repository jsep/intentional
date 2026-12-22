export interface DayCalendarProps {
  /** The day shown as picked, YYYY-MM-DD. */
  readonly day: string;
  readonly label: string;
  readonly onSelect: (day: string) => void;
}
