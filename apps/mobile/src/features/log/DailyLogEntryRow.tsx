import { journalEntryBullet } from "@t3tools/client-runtime/journal";
import { journalCommandError } from "@t3tools/client-runtime/state/journal";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { JournalEntry } from "@t3tools/contracts/journal";
import { useGT, useMessages } from "gt-react-native";
import { useState } from "react";
import { Pressable, View } from "react-native";
import Reanimated, { ReduceMotion, useAnimatedStyle, withTiming } from "react-native-reanimated";

import { AppText as Text, AppTextInput } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { IconButton } from "../../components/ui/IconButton";
import { cn } from "../../lib/cn";
import { journalEnvironment } from "../../state/journal";
import { useAtomCommand } from "../../state/use-atom-command";
import { SettingsDragHandle } from "../settings/components/SettingsDragHandle";

export function DailyLogEntryRow(props: {
  readonly environmentId: EnvironmentId;
  readonly entry: JournalEntry;
  readonly position: number;
  readonly count: number;
  /** How far the row is drawn from its place while a drag is under way. */
  readonly offset: number;
  readonly lifted: boolean;
  readonly onHeight: (height: number) => void;
  readonly onDragStart: () => void;
  readonly onDragMove: (translation: number) => void;
  readonly onDragEnd: (translation: number, cancelled: boolean) => void;
  readonly onStep: (direction: "up" | "down") => void;
  readonly onEdit: () => void;
  readonly onError: (message: string | null) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const { entry, lifted, offset } = props;
  const update = useAtomCommand(journalEnvironment.update, { reportFailure: false });
  const [toggling, setToggling] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const done = entry.status === "done";
  const canceled = entry.status === "canceled";
  const text = entry.text;
  const style = useAnimatedStyle(() => ({
    transform: [
      {
        translateY: lifted
          ? offset
          : withTiming(offset, { duration: 160, reduceMotion: ReduceMotion.System }),
      },
    ],
    zIndex: lifted ? 1 : 0,
  }));

  const toggle = async () => {
    setToggling(true);
    props.onError(null);
    const error = journalCommandError(
      await update({
        environmentId: props.environmentId,
        input: { id: entry.id, status: done ? "open" : "done" },
      }),
      m,
    );
    setToggling(false);
    if (error !== null) props.onError(error);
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
      await update({ environmentId: props.environmentId, input: { id: entry.id, text: value } }),
      m,
    );
    setSaving(false);
    if (error === null) cancelEdit();
    else setEditError(error);
  };

  return (
    <Reanimated.View
      style={style}
      onLayout={(event) => props.onHeight(event.nativeEvent.layout.height)}
      className={cn(
        "flex-row items-start gap-1 border-b border-border-subtle bg-screen py-1.5 pl-1",
        lifted && "bg-grouped-card shadow-md",
      )}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={done ? gt`Reopen: ${{ text }}` : gt`Mark complete: ${{ text }}`}
        accessibilityState={{ disabled: toggling, checked: done }}
        disabled={toggling}
        hitSlop={4}
        onPress={() => void toggle()}
        className={cn(
          "size-10 items-center justify-center active:opacity-60",
          toggling && "opacity-60",
        )}
      >
        <Text textRole="headline" className="text-foreground">
          {journalEntryBullet(entry)}
        </Text>
      </Pressable>
      <View className="min-w-0 flex-1 py-2">
        {draft === null ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={gt`Quick edit: ${{ text }}`}
            onPress={() => setDraft(entry.text)}
            className="active:opacity-70"
          >
            <Text
              textRole="body"
              className={cn(
                done || canceled ? "text-foreground-muted" : "text-foreground",
                canceled && "line-through",
              )}
            >
              {entry.text}
            </Text>
            {entry.description !== "" ? (
              <Text textRole="footnote" className="mt-0.5 text-foreground-muted">
                {entry.description}
              </Text>
            ) : null}
          </Pressable>
        ) : (
          <View className="gap-2">
            <AppTextInput
              autoFocus
              value={draft}
              maxLength={5000}
              multiline
              editable={!saving}
              submitBehavior="blurAndSubmit"
              returnKeyType="done"
              accessibilityLabel={gt`Edit log text`}
              onChangeText={(value) => {
                setDraft(value);
                setEditError(null);
              }}
              onSubmitEditing={() => void saveEdit()}
            />
            <View className="flex-row items-center gap-2">
              <Button
                size="compact"
                tone="primary"
                label={gt`Save`}
                loading={saving}
                onPress={() => void saveEdit()}
              />
              <Button
                size="compact"
                tone="text"
                label={gt`Cancel`}
                disabled={saving}
                onPress={cancelEdit}
              />
            </View>
            {editError !== null ? (
              <Text accessibilityRole="alert" className="text-sm text-danger-foreground">
                {editError}
              </Text>
            ) : null}
          </View>
        )}
      </View>
      <IconButton
        icon="ellipsis"
        accessibilityLabel={gt`Edit: ${{ text }}`}
        onPress={props.onEdit}
      />
      <SettingsDragHandle
        title={text}
        canMoveUp={props.position > 1}
        canMoveDown={props.position < props.count}
        onStart={props.onDragStart}
        onMove={props.onDragMove}
        onEnd={props.onDragEnd}
        onStep={props.onStep}
      />
    </Reanimated.View>
  );
}
