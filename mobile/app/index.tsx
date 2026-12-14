import { useCallback, useState, useRef } from "react";
import {
  FlatList,
  View,
  Pressable,
  ActivityIndicator,
  RefreshControl,
} from "react-native";
import { useFocusEffect, router } from "expo-router";
import { api, Page, Entry } from "../src/api";
import {
  Screen,
  Bar,
  Icon,
  T,
  Picture,
  s,
  usePalette,
  Action,
} from "../src/ui";
import { useSession, error } from "../src/session";
import { Card } from "../src/card";
import { visibility } from "../src/visibility";

export default function Home() {
  const c = usePalette(),
    { me, reload } = useSession();
  const [entries, set] = useState<Entry[]>([]),
    [next, page] = useState(0),
    [busy, setBusy] = useState(false);
  const run = useRef(0);
  const load = useCallback(
    async (n = 1) => {
      const id = ++run.current;
      setBusy(true);
      try {
        const data = await api<Page>("/entries?page=" + n);
        if (run.current !== id) return;
        set((old) =>
          n === 1
            ? data.items
            : [
                ...old,
                ...data.items.filter(
                  (item) => !old.some((e) => e.id === item.id),
                ),
              ],
        );
        page(data.has_more ? n + 1 : 0);
        if (n === 1) await reload();
      } catch (e) {
        error(e);
      } finally {
        if (run.current === id) setBusy(false);
      }
    },
    [reload],
  );
  useFocusEffect(
    useCallback(() => {
      void load();
      return () => {
        run.current++;
      };
    }, [load]),
  );
  const compose = () => router.push("/editor");
  if (!me) return null;
  return (
    <Screen>
      <Bar title="My journal" back={false}>
        <View style={[s.row, { gap: 5, marginRight: 6 }]}>
          <Icon name="zap" color={c.blue} size={16} />
          <T style={[s.small, { color: c.muted }]}>{me.streak}-day streak</T>
        </View>
        <Pressable
          accessibilityLabel="Profile and settings"
          onPress={() => router.push("/profile")}
        >
          <Picture
            uri={me.avatar_url}
            size={35}
            label={me.display_name}
            round
          />
        </Pressable>
      </Bar>
      <FlatList
        data={entries}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ paddingBottom: 110, flexGrow: 1 }}
        refreshControl={
          <RefreshControl
            refreshing={busy && !next}
            onRefresh={() => load()}
            tintColor={c.muted}
          />
        }
        renderItem={({ item }) => (
          <Card
            entry={item}
            toggle={() =>
              visibility(item, (updated) =>
                set((old) => old.map((e) => (e.id === item.id ? updated : e))),
              )
            }
          />
        )}
        ListEmptyComponent={
          !busy ? (
            <View style={{ alignItems: "center", marginTop: 120, gap: 12 }}>
              <Icon name="feather" size={42} color={c.blue} />
              <T style={s.heading}>Your first page</T>
              <T style={{ color: c.muted }}>What happened today?</T>
              <Action label="Write an entry" plain onPress={compose} />
            </View>
          ) : null
        }
        ListFooterComponent={
          next ? (
            busy ? (
              <ActivityIndicator />
            ) : (
              <Action plain label="Older entries" onPress={() => load(next)} />
            )
          ) : null
        }
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Write an entry"
        onPress={compose}
        style={{
          position: "absolute",
          bottom: 24,
          right: 21,
          width: 62,
          height: 62,
          borderRadius: 32,
          backgroundColor: "#096bdb",
          alignItems: "center",
          justifyContent: "center",
          elevation: 5,
          shadowOpacity: 0.15,
          shadowRadius: 8,
          shadowOffset: { height: 4, width: 0 },
        }}
      >
        <Icon name="edit-3" size={26} color="#fff" />
      </Pressable>
    </Screen>
  );
}
