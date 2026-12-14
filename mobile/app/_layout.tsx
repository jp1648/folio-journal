import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SessionProvider, useSession } from "../src/session";
import { Loading, usePalette } from "../src/ui";

function Routes() {
  const { ready, me } = useSession();
  const c = usePalette();
  if (!ready) return <Loading />;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: c.paper },
      }}
    >
      <Stack.Protected guard={!me}>
        <Stack.Screen name="signin" />
      </Stack.Protected>
      <Stack.Protected guard={!!me && !me.handle}>
        <Stack.Screen name="setup" />
      </Stack.Protected>
      <Stack.Protected guard={!!me?.handle}>
        <Stack.Screen name="index" />
        <Stack.Screen name="detail" />
        <Stack.Screen name="editor" options={{ presentation: "modal" }} />
        <Stack.Screen name="profile" />
      </Stack.Protected>
    </Stack>
  );
}
export default function Layout() {
  return (
    <SessionProvider>
      <StatusBar style="auto" />
      <Routes />
    </SessionProvider>
  );
}
