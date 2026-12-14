import * as Secure from "expo-secure-store";
import * as Picker from "expo-image-picker";
import * as Manipulator from "expo-image-manipulator";
import { File, Paths } from "expo-file-system";
import { fetch as nativeFetch } from "expo/fetch";

export type User = {
  id: string;
  handle: string | null;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  banner_url: string | null;
  timezone: string;
  reminder_time: string | null;
  entry_count: number;
  streak: number;
  wrote_today: boolean;
  profile_url: string;
};
export type Draft = {
  title: string;
  body: string;
  is_public: boolean;
  photo_urls: string[];
};
export type Entry = Draft & {
  id: string;
  created_at: string;
  updated_at: string;
};
export type Page = { items: Entry[]; has_more: boolean };
type Tokens = { access_token: string; refresh_token: string };
export const host = process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000";
let session: Tokens | null = null;
let renewing: Promise<void> | undefined;
export const headers = () =>
  session
    ? { Authorization: "Bearer " + session.access_token }
    : ({} as Record<string, string>);
export async function restore() {
  const saved = await Secure.getItemAsync("folio.auth");
  session = saved ? JSON.parse(saved) : null;
  return !!session;
}
export async function forget() {
  session = null;
  await Secure.deleteItemAsync("folio.auth");
}
async function store(tokens: Tokens) {
  await Secure.setItemAsync("folio.auth", JSON.stringify(tokens));
  session = tokens;
}
export class Expired extends Error {}
async function refresh() {
  const old = session;
  try {
    const next = await api<Tokens>(
      "/auth/refresh",
      "POST",
      { refresh_token: old?.refresh_token },
      false,
    );
    if (session === old) await store(next);
  } catch (e) {
    if (e instanceof Expired) await forget();
    throw e;
  }
}
export async function api<T = void>(
  path: string,
  method = "GET",
  body?: unknown,
  auth = true,
): Promise<T> {
  const original = session;
  const request = () =>
    fetch(host + "/v1" + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        ...(auth ? headers() : {}),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  let response = await request();
  if (response.status === 401 && auth && session) {
    if (original === session)
      await (renewing ??= refresh().finally(() => {
        renewing = undefined;
      }));
    response = await request();
  }
  if (response.status === 204) return undefined as T;
  const json = await response.json();
  if (!response.ok) {
    if (response.status === 401 && (auth || path === "/auth/refresh"))
      throw new Expired("Sign in again to continue.");
    throw new Error(
      typeof json.detail === "string"
        ? json.detail
        : json.detail?.[0]?.msg || "Please check your details.",
    );
  }
  return json;
}
export async function signIn(method: string, token: string) {
  await store(await api<Tokens>("/auth/" + method, "POST", { token }, false));
}
export async function pickPhoto() {
  const result = await Picker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    quality: 1,
  });
  if (result.canceled) return;
  const { uri, width, height } = result.assets[0];
  const size =
    width >= height
      ? { width: Math.min(width, 2048) }
      : { height: Math.min(height, 2048) };
  const photo = await Manipulator.manipulateAsync(uri, [{ resize: size }], {
    compress: 0.85,
    format: Manipulator.SaveFormat.JPEG,
  });
  const file = new File(photo.uri);
  const saved = new File(Paths.document, file.name);
  file.move(saved);
  return saved.uri;
}
export async function upload(uri: string) {
  if (uri.startsWith("/media/")) return uri;
  const file = new File(uri);
  const intent = await api<{ url: string; upload_url: string }>(
    "/uploads",
    "POST",
    { size: file.size },
  );
  const response = await nativeFetch(intent.upload_url, {
    method: "PUT",
    headers: { "Content-Type": "image/jpeg" },
    body: file,
  });
  if (!response.ok) throw new Error("Photo upload failed. Please retry.");
  return intent.url;
}
export function cleanLocal(uris: (string | null)[]) {
  for (const uri of uris) {
    if (!uri?.startsWith(Paths.document.uri)) continue;
    const file = new File(uri);
    if (file.exists) file.delete();
  }
}
