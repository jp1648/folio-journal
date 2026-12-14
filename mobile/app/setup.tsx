import { useState } from "react";
import { View } from "react-native";
import { api } from "../src/api";
import { useSession, error, zone } from "../src/session";
import { T, Action, Screen, Field, s, Reminder, usePalette } from "../src/ui";

export default function Setup() {
  const c = usePalette();
  const { reload, exit } = useSession();
  const [name, setName] = useState(""),
    [handle, setHandle] = useState("");
  const [time, change] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  async function submit() {
    setBusy(true);
    try {
      await api("/me", "PATCH", {
        handle,
        display_name: name,
        timezone: zone(),
        reminder_time: time,
      });
      await reload(true);
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen scroll>
      <View style={[s.pad, { flex: 1, justifyContent: "center" }]}>
        <T style={s.heading}>Make it yours</T>
        <T style={{ color: c.muted }}>
          Your name and handle appear on your public profile. Entries start
          private.
        </T>
        <Field
          value={name}
          onChangeText={setName}
          placeholder="Display name"
          maxLength={64}
        />
        <Field
          autoCorrect={false}
          autoCapitalize="none"
          value={handle}
          onChangeText={(v) => setHandle(v.toLowerCase().replace(/^@/, ""))}
          maxLength={24}
          placeholder="Handle"
        />
        <T style={[s.small, { color: c.muted }]}>
          Choose a permanent handle of 3–24 letters, numbers or underscores.
        </T>
        <Reminder value={time} change={change} />
        <Action
          label="Start journaling"
          disabled={busy || !name.trim() || !/^\w{3,24}$/.test(handle)}
          onPress={submit}
        />
        <Action label="Sign out" plain onPress={() => exit().catch(error)} />
      </View>
    </Screen>
  );
}
