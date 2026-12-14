import { useCallback, useState } from "react";
import { Alert } from "react-native";
import { useFocusEffect, useLocalSearchParams, router } from "expo-router";
import Storage from "@react-native-async-storage/async-storage";
import { api, Entry } from "../src/api";
import { Card } from "../src/card";
import { Screen, Bar, Loading, ButtonIcon } from "../src/ui";
import { error, useMe } from "../src/session";
import { visibility } from "../src/visibility";

export default function Detail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const [entry, set] = useState<Entry>();
  useFocusEffect(
    useCallback(() => {
      api<Entry>("/entries/" + id)
        .then(set)
        .catch((e) => {
          error(e);
          router.replace("/");
        });
    }, [id]),
  );
  function remove() {
    Alert.alert("Delete entry?", "This cannot be undone.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await api("/entries/" + id, "DELETE");
            await Storage.removeItem("draft:" + me.id + ":" + id);
            router.replace("/");
          } catch (e) {
            error(e);
          }
        },
      },
    ]);
  }
  if (!entry) return <Loading />;
  return (
    <Screen scroll>
      <Bar title="Entry">
        <ButtonIcon name="trash-2" label="Delete entry" onPress={remove} />
      </Bar>
      <Card detail entry={entry} toggle={() => visibility(entry, set)} />
    </Screen>
  );
}
