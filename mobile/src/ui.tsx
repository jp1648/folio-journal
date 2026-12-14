import React from "react";
import {
  View,
  Text,
  TextInput,
  Pressable,
  Image,
  StyleSheet,
  useColorScheme,
  Switch,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
  ScrollView,
  type TextProps,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import DateTimePicker from "@react-native-community/datetimepicker";
import { router } from "expo-router";
import { host, headers } from "./api";

export function usePalette() {
  return useColorScheme() === "dark"
    ? {
        paper: "#0d1117",
        ink: "#f2f6fc",
        muted: "#a0aaba",
        line: "#293340",
        blue: "#64b3ff",
        soft: "#182636",
        red: "#ff757c",
      }
    : {
        paper: "#ffffff",
        ink: "#131d2c",
        muted: "#5d6b7c",
        line: "#e2e7ed",
        blue: "#096bdb",
        soft: "#edf5ff",
        red: "#c3303a",
      };
}
export const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 10 },
  spread: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  pad: { padding: 20, gap: 18 },
  heading: { fontSize: 25, fontWeight: "800", letterSpacing: -0.7 },
  name: { fontWeight: "700", fontSize: 16 },
  small: { fontSize: 14 },
});
export function T({ style, ...props }: TextProps) {
  const c = usePalette();
  return <Text {...props} style={[{ color: c.ink, fontSize: 16 }, style]} />;
}
export function Field({ style, ...props }: TextInputProps) {
  const c = usePalette();
  return (
    <TextInput
      placeholderTextColor={c.muted}
      {...props}
      style={[
        {
          borderWidth: 1,
          borderRadius: 12,
          borderColor: c.line,
          color: c.ink,
          paddingHorizontal: 14,
          paddingVertical: 14,
          fontSize: 17,
        },
        style,
      ]}
    />
  );
}
type IconName = React.ComponentProps<typeof Feather>["name"];
export function Icon({
  name,
  size = 20,
  color,
}: {
  name: IconName;
  size?: number;
  color?: string;
}) {
  const c = usePalette();
  return <Feather name={name} size={size} color={color || c.ink} />;
}
export function Action({
  label,
  onPress,
  icon,
  plain,
  danger,
  disabled,
}: {
  label: string;
  onPress: () => void;
  icon?: IconName;
  plain?: boolean;
  danger?: boolean;
  disabled?: boolean;
}) {
  const c = usePalette(),
    color = danger ? c.red : plain ? c.blue : "#fff";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        s.row,
        {
          justifyContent: "center",
          minHeight: 44,
          paddingHorizontal: plain ? 0 : 18,
          borderRadius: 25,
          backgroundColor: plain ? "transparent" : "#096bdb",
          opacity: pressed || disabled ? 0.5 : 1,
        },
      ]}
    >
      {icon && <Icon name={icon} color={color} size={18} />}
      <T style={{ color, fontWeight: "700" }}>{label}</T>
    </Pressable>
  );
}
export function ButtonIcon({
  name,
  label,
  onPress,
}: {
  name: IconName;
  label: string;
  onPress: () => void;
}) {
  const c = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={8}
      style={{ padding: 6 }}
    >
      <Icon name={name} size={19} color={c.muted} />
    </Pressable>
  );
}
export function Screen({
  children,
  scroll = false,
}: React.PropsWithChildren<{ scroll?: boolean }>) {
  const c = usePalette();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {scroll ? (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ flexGrow: 1 }}
          >
            {children}
          </ScrollView>
        ) : (
          children
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
export function Bar({
  title,
  children,
  back = true,
}: React.PropsWithChildren<{ title: string; back?: boolean }>) {
  const c = usePalette();
  return (
    <View
      style={[
        s.spread,
        {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderColor: c.line,
          paddingHorizontal: 16,
          minHeight: 58,
        },
      ]}
    >
      {back && (
        <ButtonIcon
          name="arrow-left"
          label="Go back"
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/")
          }
        />
      )}
      <T
        style={{
          flex: 1,
          fontWeight: "800",
          fontSize: 20,
          letterSpacing: -0.5,
        }}
      >
        {title}
      </T>
      {children}
    </View>
  );
}
export function Loading() {
  return (
    <Screen>
      <ActivityIndicator style={{ flex: 1 }} />
    </Screen>
  );
}
export function Picture({
  uri,
  size,
  label = "Journal photo",
  round = false,
}: {
  uri: string | null;
  size?: number;
  label?: string;
  round?: boolean;
}) {
  const c = usePalette();
  const style = {
    ...(size ? { width: size, height: size } : { flex: 1 }),
    borderRadius: round ? 100 : 0,
    backgroundColor: c.soft,
  };
  return uri ? (
    <Image
      accessibilityLabel={label}
      source={
        uri.startsWith("/")
          ? { uri: host + uri, headers: headers(), cache: "reload" }
          : { uri }
      }
      style={style}
    />
  ) : (
    <View style={[style, { alignItems: "center", justifyContent: "center" }]}>
      <T
        style={{
          fontSize: (size || 60) * 0.44,
          fontWeight: "800",
          color: c.blue,
        }}
      >
        {label.slice(0, 1).toUpperCase()}
      </T>
    </View>
  );
}
export function Reminder({
  value,
  change,
}: {
  value: string | null;
  change: (t: string | null) => void;
}) {
  const [open, show] = React.useState(false);
  const [h, m] = (value || "20:00").split(":").map(Number);
  const date = new Date();
  date.setHours(h, m, 0, 0);
  return (
    <View style={{ gap: 6 }}>
      <View style={s.spread}>
        <View style={s.row}>
          <Icon name="bell" />
          <T style={s.name}>Daily reminder</T>
        </View>
        <Switch
          value={!!value}
          onValueChange={(v) => change(v ? "20:00" : null)}
        />
      </View>
      {!!value && (
        <View style={s.spread}>
          <T>Remind me at</T>
          {Platform.OS === "android" && (
            <Action
              plain
              label={date.toLocaleTimeString([], {
                hour: "numeric",
                minute: "2-digit",
              })}
              onPress={() => show(true)}
            />
          )}
          {(Platform.OS === "ios" || open) && (
            <DateTimePicker
              mode="time"
              value={date}
              onChange={(_, d) => {
                show(false);
                if (d) change(d.toTimeString().slice(0, 5));
              }}
            />
          )}
        </View>
      )}
    </View>
  );
}
