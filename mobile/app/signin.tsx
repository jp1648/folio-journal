import { useState, useEffect, useRef } from "react";
import { View, Platform } from "react-native";
import * as Apple from "expo-apple-authentication";
import {
  GoogleSignin,
  isSuccessResponse,
} from "@react-native-google-signin/google-signin";
import { useLocalSearchParams } from "expo-router";
import { api, signIn } from "../src/api";
import { useSession, error } from "../src/session";
import { Screen, Action, T, Field, s, Icon, usePalette } from "../src/ui";

export default function SignIn() {
  const { reload } = useSession();
  const { token } = useLocalSearchParams<{ token?: string }>();
  const [email, address] = useState(""),
    [code, setCode] = useState("");
  const [busy, working] = useState(false),
    [sent, setSent] = useState(false);
  const used = useRef("");
  const c = usePalette();
  async function run(task: () => Promise<void>) {
    if (busy) return;
    working(true);
    try {
      await task();
    } catch (e: any) {
      if (e.code !== "ERR_REQUEST_CANCELED") error(e);
    } finally {
      working(false);
    }
  }
  async function verify(provider: string, credential: string) {
    await signIn(provider, credential);
    await reload();
  }
  useEffect(() => {
    if (token && used.current !== token) {
      used.current = token;
      void run(() => verify("magic/verify", token));
    }
  }, [token]);
  async function google() {
    const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
    if (!webClientId)
      throw new Error("Configure a Google client ID for this build first.");
    GoogleSignin.configure({
      webClientId,
      iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    });
    await GoogleSignin.hasPlayServices();
    const result = await GoogleSignin.signIn();
    if (isSuccessResponse(result) && result.data.idToken)
      await verify("google", result.data.idToken);
  }
  async function apple() {
    const result = await Apple.signInAsync();
    if (result.identityToken) await verify("apple", result.identityToken);
  }
  return (
    <Screen scroll>
      <View
        style={[
          s.pad,
          { flex: 1, justifyContent: "center", paddingHorizontal: 30 },
        ]}
      >
        <Icon name="feather" size={46} color={c.blue} />
        <T style={[s.heading, { fontSize: 38 }]}>
          {sent ? "Check your inbox" : "Folio"}
        </T>
        <T
          style={{
            fontSize: 18,
            color: c.muted,
            marginBottom: 14,
            lineHeight: 26,
          }}
        >
          {sent
            ? "Open the link sent to " +
              email +
              " or paste your sign-in code below."
            : "A journal of your own. Write privately and share the entries you choose."}
        </T>
        {sent ? (
          <>
            <Field
              value={code}
              onChangeText={setCode}
              placeholder="Sign-in code"
              autoCapitalize="none"
              autoCorrect={false}
            />
            <Action
              disabled={busy || !code.trim()}
              label="Sign in"
              onPress={() => run(() => verify("magic/verify", code.trim()))}
            />
            <Action
              plain
              label="Use another address"
              onPress={() => setSent(false)}
            />
          </>
        ) : (
          <>
            {Platform.OS === "ios" && (
              <Apple.AppleAuthenticationButton
                buttonType={Apple.AppleAuthenticationButtonType.SIGN_IN}
                buttonStyle={Apple.AppleAuthenticationButtonStyle.BLACK}
                cornerRadius={24}
                style={{ height: 48 }}
                onPress={() => run(apple)}
              />
            )}
            <Action
              label="Continue with Google"
              onPress={() => run(google)}
              disabled={busy}
            />
            <View style={[s.row, { marginVertical: 8 }]}>
              <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
              <T style={[s.small, { color: c.muted }]}>or</T>
              <View style={{ flex: 1, height: 1, backgroundColor: c.line }} />
            </View>
            <Field
              autoCapitalize="none"
              autoComplete="email"
              keyboardType="email-address"
              value={email}
              onChangeText={address}
              placeholder="Email address"
            />
            <Action
              label={busy ? "One moment…" : "Email me a magic link"}
              icon="mail"
              disabled={busy || !email.trim()}
              onPress={() =>
                run(async () => {
                  await api(
                    "/auth/magic/request",
                    "POST",
                    { email: email.trim() },
                    false,
                  );
                  setSent(true);
                })
              }
            />
          </>
        )}
      </View>
    </Screen>
  );
}
