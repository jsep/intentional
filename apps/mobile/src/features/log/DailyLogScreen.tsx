import { useAtomValue } from "@effect/atom-react";
import { minuteTick } from "@t3tools/client-runtime/clock";
import {
  journalDayAtMinute,
  journalDayDate,
  journalEnvironmentId,
  shiftJournalDay,
} from "@t3tools/client-runtime/journal";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { useGT } from "gt-react-native";
import { use, useState, useSyncExternalStore, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppText as Text } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { EmptyState } from "../../components/ui/EmptyState";
import { IconButton } from "../../components/ui/IconButton";
import { ScreenScrollView } from "../../components/ui/ScreenScrollView";
import { useFormattingLocale } from "../../i18n/formattingLocale";
import { NativeWorkspaceTabActivityContext } from "../../native/v5-workspace-context";
import { useEnvironments } from "../../state/environments";
import { connectedEnvironmentIdsAtom } from "../../state/presentation";
import {
  useHardwareKeyboardCommand,
  type HardwareKeyboardCommand,
} from "../keyboard/hardwareKeyboardCommands";
import { useWorkspaceTabControls } from "../layout/workspace/WorkspaceTabsContext";
import { SettingsScreen } from "../settings/components/SettingsScreen";
import { DailyLog } from "./DailyLog";
import { DailyLogDaySheet } from "./DailyLogDaySheet";

const DAY_COMMANDS: ReadonlyArray<HardwareKeyboardCommand> = ["previousDay", "nextDay", "today"];

/** The Daily Log tab: one day of tasks, events and notes from a connected environment. */
export function DailyLogScreen(props: { readonly headerTrailing?: ReactNode }) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const insets = useSafeAreaInsets();
  const workspace = useWorkspaceTabControls();
  const headerOnly = use(NativeWorkspaceTabActivityContext)?.headerOnly === true;
  const today = journalDayAtMinute(
    useSyncExternalStore(minuteTick.subscribe, minuteTick.getSnapshot, minuteTick.getSnapshot),
  );
  // Null follows today, so the log turns the page at midnight.
  const [picked, setPicked] = useState<string | null>(null);
  const day = picked ?? today;
  const [choosingDay, setChoosingDay] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const connected = useAtomValue(connectedEnvironmentIdsAtom);
  const { environments, isReady } = useEnvironments();
  const [preferred, setPreferred] = useState<EnvironmentId | null>(null);
  const environmentId = journalEnvironmentId(preferred, connected);
  const goTo = (next: string) => {
    setPicked(next === today ? null : next);
    setNotice(null);
  };
  useHardwareKeyboardCommand(DAY_COMMANDS, (command) => {
    if (command === "previousDay") goTo(shiftJournalDay(day, -1));
    else if (command === "nextDay") goTo(shiftJournalDay(day, 1));
    else if (command === "today") goTo(today);
    else return false;
  });

  const formatDay = (value: string, withYear: boolean) =>
    journalDayDate(value).toLocaleDateString(locale, {
      calendar: "gregory",
      weekday: "long",
      month: "long",
      day: "numeric",
      ...(withYear ? { year: "numeric" } : {}),
    });
  const heading = formatDay(day, day.slice(0, 4) !== today.slice(0, 4));
  const environmentMenu =
    connected.length > 1
      ? [
          {
            title: gt`Environment`,
            icon: "desktopcomputer" as const,
            items: connected.map((id) => ({
              id,
              title:
                environments.find((environment) => environment.environmentId === id)?.label ?? id,
              selected: id === environmentId,
              onPress: () => setPreferred(id),
            })),
          },
        ]
      : undefined;

  return (
    <SettingsScreen
      title={gt({ context: "screen title" })`Daily Log`}
      menus={environmentMenu}
      trailing={props.headerTrailing}
      workspaceRoot
      avoidsKeyboard
    >
      {headerOnly ? null : (
        <ScreenScrollView
          contentInsetAdjustmentBehavior="automatic"
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          className="flex-1"
          contentContainerClassName="gap-4 px-5 pt-2"
          contentContainerStyle={{
            paddingBottom: Math.max(
              Math.max(insets.bottom, 18) + 18,
              workspace?.bottomClearance ?? 0,
            ),
          }}
        >
          <View className="w-full max-w-[720px] gap-4 self-center">
            <View className="flex-row items-center">
              <IconButton
                icon="chevron.left"
                accessibilityLabel={gt`Previous day`}
                onPress={() => goTo(shiftJournalDay(day, -1))}
              />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={gt`Choose a day, ${{ day: heading }}`}
                onPress={() => setChoosingDay(true)}
                className="min-w-0 flex-1 items-center px-1 active:opacity-60"
              >
                <Text textRole="title" numberOfLines={1} className="font-t3-bold text-foreground">
                  {heading}
                </Text>
              </Pressable>
              <IconButton
                icon="chevron.right"
                accessibilityLabel={gt`Next day`}
                onPress={() => goTo(shiftJournalDay(day, 1))}
              />
            </View>
            <View className="items-center">
              {day === today ? (
                <Text textRole="label" className="font-t3-medium text-primary">
                  {gt({ context: "the current day" })`Today`}
                </Text>
              ) : (
                <Button
                  size="compact"
                  tone="text"
                  icon="calendar"
                  label={gt({ context: "jump to the current day" })`Today`}
                  onPress={() => goTo(today)}
                />
              )}
            </View>
            {notice !== null ? (
              <Text textRole="footnote" className="text-center text-foreground-muted">
                {notice}
              </Text>
            ) : null}
            {environmentId === null ? (
              isReady ? (
                <EmptyState
                  variant="plain"
                  title={gt`No environment connected`}
                  detail={gt`Connect an environment to open its daily log.`}
                />
              ) : null
            ) : (
              <DailyLog
                key={`${environmentId}:${day}`}
                environmentId={environmentId}
                day={day}
                today={today}
                onMoved={(target) =>
                  setNotice(
                    gt`Task moved to ${{ date: formatDay(target, target.slice(0, 4) !== today.slice(0, 4)) }}.`,
                  )
                }
              />
            )}
          </View>
        </ScreenScrollView>
      )}
      {choosingDay ? (
        <DailyLogDaySheet day={day} onSelect={goTo} onClose={() => setChoosingDay(false)} />
      ) : null}
    </SettingsScreen>
  );
}
