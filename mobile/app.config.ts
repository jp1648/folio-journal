import type { ExpoConfig } from "expo/config";
const iosID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
const config: ExpoConfig = {
  name: "Folio",
  platforms: ["ios", "android"],
  slug: "folio-journal",
  version: "1.0.0",
  scheme: "foliojournal",
  userInterfaceStyle: "automatic",
  ios: {
    bundleIdentifier: "app.folio.journal",
    usesAppleSignIn: true,
    infoPlist: { NSAppTransportSecurity: { NSAllowsLocalNetworking: true } },
  },
  android: { package: "app.folio.journal", allowBackup: false },
  plugins: [
    "expo-router",
    "expo-secure-store",
    "expo-apple-authentication",
    "expo-notifications",
    [
      "expo-image-picker",
      {
        photosPermission: "Choose photos for your journal.",
        cameraPermission: false,
        microphonePermission: false,
      },
    ],
  ],
};
if (iosID)
  config.plugins!.push([
    "@react-native-google-signin/google-signin",
    { iosUrlScheme: iosID.split(".").reverse().join(".") },
  ]);
export default config;
