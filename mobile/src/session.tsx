import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import { Alert, AppState } from "react-native";
import Storage from "@react-native-async-storage/async-storage";
import { api, User, restore, forget, Expired, cleanLocal } from "./api";
import { reminders } from "./reminders";

export const zone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export function error(e: unknown) {
  Alert.alert("Folio", e instanceof Error ? e.message : String(e));
}
type Session = {
  me: User | null;
  ready: boolean;
  reload: (ask?: boolean) => Promise<void>;
  exit: (remove?: boolean) => Promise<void>;
};
const Context = createContext<Session>(null!);
export const useSession = () => useContext(Context);
export const useMe = () => useSession().me!;
export function SessionProvider({ children }: React.PropsWithChildren) {
  const [me, set] = useState<User | null>(null);
  const [ready, setReady] = useState(false);
  const reload = useCallback(async (ask = false) => {
    try {
      let profile = await api<User>("/me");
      if (profile.handle && profile.timezone !== zone())
        profile = await api<User>("/me", "PATCH", { timezone: zone() });
      set(profile);
      if (profile.handle)
        void reminders(profile.reminder_time, profile.wrote_today, ask);
    } catch (e) {
      if (e instanceof Expired) {
        set(null);
        await forget();
        void reminders(null, false);
      }
      throw e;
    }
  }, []);
  useEffect(() => {
    restore()
      .then((ok) => (ok ? reload() : undefined))
      .catch(error)
      .finally(() => setReady(true));
  }, [reload]);
  useEffect(() => {
    if (!me) return;
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") reload().catch(error);
    });
    return () => sub.remove();
  }, [!!me, reload]);
  async function exit(remove = false) {
    if (remove) {
      await api("/me", "DELETE");
      const keys = (await Storage.getAllKeys()).filter((k) =>
        k.startsWith("draft:" + me?.id + ":"),
      );
      for (const [, value] of await Storage.multiGet(keys)) {
        if (value) cleanLocal(JSON.parse(value).photo_urls);
      }
      await Storage.multiRemove(keys);
    } else {
      await api("/auth/logout", "POST");
    }
    set(null);
    await forget();
    void reminders(null, false);
  }
  return (
    <Context.Provider value={{ me, ready, exit, reload }}>
      {children}
    </Context.Provider>
  );
}
