import { Alert } from "react-native";
import { api, Entry } from "./api";
import { error } from "./session";

export function visibility(entry: Entry, done: (updated: Entry) => void) {
  const action = entry.is_public ? "Make private" : "Make public";
  Alert.alert(
    action + "?",
    entry.is_public
      ? "The public link will stop working."
      : "Anyone with the link will be able to read this entry and see its photos.",
    [
      { text: "Cancel", style: "cancel" },
      {
        text: action,
        onPress: () =>
          api<Entry>("/entries/" + entry.id, "PATCH", {
            is_public: !entry.is_public,
          })
            .then(done)
            .catch(error),
      },
    ],
  );
}
