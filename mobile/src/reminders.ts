import * as N from "expo-notifications";
import { Platform, Alert } from "react-native";
import { reminderDates } from "./habits";

N.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});
let pending = Promise.resolve();
export function reminders(time: string | null, wrote: boolean, ask = false) {
  // Serialize changes so an old refresh cannot reinstall today's reminder.
  pending = pending
    .then(async () => {
      await N.cancelAllScheduledNotificationsAsync();
      if (!time) return;
      if (Platform.OS === "android")
        await N.setNotificationChannelAsync("daily", {
          name: "Daily journal",
          importance: N.AndroidImportance.DEFAULT,
        });
      const permissions = ask
        ? await N.requestPermissionsAsync()
        : await N.getPermissionsAsync();
      if (!permissions.granted) {
        if (ask)
          Alert.alert(
            "Allow notifications",
            "Enable notifications in device settings to receive reminders.",
          );
        return;
      }
      await Promise.all(
        reminderDates(new Date(), time, wrote).map((date) =>
          N.scheduleNotificationAsync({
            content: {
              title: "A moment for your journal",
              body: "What do you want to remember about today?",
            },
            trigger: {
              type: N.SchedulableTriggerInputTypes.DATE,
              date,
              channelId: "daily",
            },
          }),
        ),
      );
    })
    .catch(() =>
      Alert.alert(
        "Couldn’t schedule reminders",
        "Check notification permissions and try again.",
      ),
    );
  return pending;
}
