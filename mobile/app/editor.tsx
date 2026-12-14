import { useEffect, useRef, useState } from "react";
import {
  View,
  Switch,
  TextInput,
  Alert,
  Pressable,
  ScrollView,
} from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import Storage from "@react-native-async-storage/async-storage";
import { Draft, Entry, api, pickPhoto, upload, cleanLocal } from "../src/api";
import { useMe, error, useSession } from "../src/session";
import {
  Action,
  Bar,
  Screen,
  Loading,
  T,
  Icon,
  Picture,
  s,
  usePalette,
} from "../src/ui";

const blank: Draft = { title: "", body: "", photo_urls: [], is_public: false };
export default function Editor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const me = useMe(),
    { reload } = useSession(),
    c = usePalette();
  const key = "draft:" + me.id + ":" + (id || "new");
  const [draft, set] = useState<Draft>(),
    [busy, working] = useState(false),
    [status, note] = useState("");
  const writes = useRef(Promise.resolve());
  const initial = useRef(blank);
  useEffect(() => {
    async function load() {
      if (id) {
        const { title, body, is_public, photo_urls } = await api<Entry>(
          "/entries/" + id,
        );
        initial.current = { title, body, is_public, photo_urls };
      }
      const stored = await Storage.getItem(key);
      if (stored) {
        const local: Draft = JSON.parse(stored);
        // Never let a stale local draft re-publish a now-private entry.
        if (id && !initial.current.is_public) local.is_public = false;
        set(local);
        note("Draft restored");
      } else set(initial.current);
    }
    load().catch((e) => {
      error(e);
      router.back();
    });
  }, [key, id]);
  if (!draft) return <Loading />;
  const d = draft;
  function update(changes: Partial<Draft>) {
    const next = { ...d, ...changes };
    set(next);
    note("Saving draft…");
    writes.current = writes.current
      .then(() => Storage.setItem(key, JSON.stringify(next)))
      .then(() => note("Draft saved on device"))
      .catch(() => note("Couldn’t save draft"));
  }
  async function save() {
    working(true);
    try {
      const photo_urls = await Promise.all(d.photo_urls.map(upload));
      await api(id ? "/entries/" + id : "/entries", id ? "PATCH" : "POST", {
        ...d,
        photo_urls,
      });
      await writes.current;
      await Storage.removeItem(key);
      cleanLocal(d.photo_urls);
      router.back();
      reload().catch(error);
    } catch (e) {
      error(e);
      working(false);
    }
  }
  async function pick() {
    working(true);
    try {
      const uri = await pickPhoto();
      if (uri) update({ photo_urls: [...d.photo_urls, uri] });
    } catch (e) {
      error(e);
    } finally {
      working(false);
    }
  }
  async function discard() {
    await writes.current;
    await Storage.removeItem(key);
    cleanLocal(d.photo_urls);
    router.back();
  }
  return (
    <Screen>
      <Bar title={id ? "Edit entry" : "New entry"}>
        <Action
          disabled={
            busy || !(d.title.trim() || d.body.trim() || d.photo_urls.length)
          }
          label={busy ? "…" : d.is_public ? "Publish" : "Save"}
          onPress={save}
        />
      </Bar>
      <ScrollView
        contentContainerStyle={[s.pad, { flexGrow: 1 }]}
        keyboardShouldPersistTaps="handled"
      >
        <TextInput
          style={{ fontSize: 26, fontWeight: "700", color: c.ink }}
          editable={!busy}
          value={d.title}
          onChangeText={(title) => update({ title })}
          placeholder="Title"
          placeholderTextColor={c.muted}
          maxLength={180}
        />
        <TextInput
          multiline
          scrollEnabled={false}
          editable={!busy}
          style={{
            fontSize: 18,
            color: c.ink,
            lineHeight: 27,
            flexGrow: 1,
            minHeight: 180,
            textAlignVertical: "top",
          }}
          value={d.body}
          onChangeText={(body) => update({ body })}
          placeholder="What’s on your mind?"
          placeholderTextColor={c.muted}
          maxLength={100000}
        />
        <View style={s.row}>
          {d.photo_urls.map((uri) => (
            <Pressable
              key={uri}
              disabled={busy}
              accessibilityLabel="Remove photo"
              onPress={() => {
                update({ photo_urls: d.photo_urls.filter((p) => p !== uri) });
                cleanLocal([uri]);
              }}
              style={{ overflow: "hidden", borderRadius: 12 }}
            >
              <Picture uri={uri} size={70} />
              <View
                style={{
                  position: "absolute",
                  right: 4,
                  top: 4,
                  borderRadius: 12,
                  backgroundColor: "#152131",
                  padding: 2,
                }}
              >
                <Icon name="x" size={14} color="#fff" />
              </View>
            </Pressable>
          ))}
        </View>
        <View style={s.spread}>
          <T style={{ fontSize: 13, color: c.muted }}>
            {status || "Markdown supported"}
          </T>
          {!!status && (
            <Action
              plain
              danger
              disabled={busy}
              label="Discard draft"
              onPress={() =>
                Alert.alert(
                  "Discard draft?",
                  "Your unsaved changes will be lost.",
                  [
                    { text: "Cancel" },
                    {
                      text: "Discard",
                      style: "destructive",
                      onPress: () => discard().catch(error),
                    },
                  ],
                )
              }
            />
          )}
        </View>
      </ScrollView>
      <View
        style={[
          s.spread,
          {
            borderTopWidth: 1,
            borderColor: c.line,
            paddingHorizontal: 20,
            paddingVertical: 10,
          },
        ]}
      >
        <Action
          icon="image"
          plain
          label="Add photo"
          disabled={busy || d.photo_urls.length === 4}
          onPress={pick}
        />
        <View style={s.row}>
          <Icon name={d.is_public ? "globe" : "lock"} size={17} />
          <T>{d.is_public ? "Public" : "Private"}</T>
          <Switch
            accessibilityLabel="Public entry"
            value={d.is_public}
            disabled={busy}
            onValueChange={(is_public) => update({ is_public })}
          />
        </View>
      </View>
    </Screen>
  );
}
