import { View, Share, Pressable, StyleSheet, Linking } from "react-native";
import { router } from "expo-router";
import Markdown from "react-native-markdown-display";
import { Entry } from "./api";
import { useMe, error } from "./session";
import { preview } from "./habits";
import { usePalette, Picture, T, Icon, s, ButtonIcon } from "./ui";

export function Card({
  entry: e,
  detail = false,
  toggle,
}: {
  entry: Entry;
  detail?: boolean;
  toggle: () => void;
}) {
  const c = usePalette(),
    me = useMe();
  const body = detail ? e.body : preview(e.body);
  const read = () => router.push({ pathname: "/detail", params: { id: e.id } });
  const edit = () => router.push({ pathname: "/editor", params: { id: e.id } });
  const date = new Date(e.created_at);
  return (
    <View
      style={{
        padding: 16,
        gap: 11,
        flexDirection: "row",
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderColor: c.line,
      }}
    >
      <Picture uri={me.avatar_url} label={me.display_name} size={42} round />
      <View style={{ flex: 1, gap: 7 }}>
        <View
          style={{
            flexDirection: "row",
            gap: 6,
            alignItems: "baseline",
            flexWrap: "wrap",
          }}
        >
          <T style={s.name}>{me.display_name}</T>
          <T style={[s.small, { color: c.muted }]}>
            @{me.handle} ·{" "}
            {date.toLocaleDateString(undefined, {
              month: "short",
              day: "numeric",
              year:
                detail || date.getFullYear() !== new Date().getFullYear()
                  ? "numeric"
                  : undefined,
            })}
          </T>
        </View>
        <Pressable disabled={detail} onPress={read} style={{ gap: 5 }}>
          {!!e.title && (
            <T
              numberOfLines={detail ? undefined : 2}
              style={{
                fontSize: detail ? 24 : 19,
                fontWeight: "700",
                letterSpacing: -0.25,
              }}
            >
              {e.title}
            </T>
          )}
          {!!body && (
            <Markdown
              rules={{ image: () => null }}
              onLinkPress={(url) => {
                if (!detail) read();
                else if (/^https?:\/\//i.test(url))
                  Linking.openURL(url).catch(error);
                return false;
              }}
              style={{
                body: {
                  color: c.ink,
                  fontSize: detail ? 17 : 16,
                  lineHeight: detail ? 25 : 23,
                },
                paragraph: { marginTop: 0, marginBottom: detail ? 10 : 0 },
                link: { color: c.blue },
                code_inline: { backgroundColor: c.soft },
                fence: { backgroundColor: c.soft },
                blockquote: { backgroundColor: c.soft },
              }}
            >
              {body}
            </Markdown>
          )}
          {body !== e.body && <T style={{ color: c.blue }}>Show more</T>}
          {e.photo_urls.length > 0 && (
            <View
              style={{
                height: detail ? 320 : 202,
                marginTop: 6,
                borderRadius: 16,
                gap: 3,
                overflow: "hidden",
              }}
            >
              {[e.photo_urls.slice(0, 2), e.photo_urls.slice(2)].map(
                (row, i) =>
                  row.length ? (
                    <View
                      key={i}
                      style={{ flexDirection: "row", gap: 3, flex: 1 }}
                    >
                      {row.map((uri) => (
                        <Picture uri={uri} key={uri} />
                      ))}
                    </View>
                  ) : null,
              )}
            </View>
          )}
        </Pressable>
        <View style={s.spread}>
          <Pressable
            onPress={toggle}
            hitSlop={6}
            style={[
              s.row,
              {
                backgroundColor: c.soft,
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 20,
                gap: 5,
              },
            ]}
          >
            <Icon
              name={e.is_public ? "globe" : "lock"}
              size={13}
              color={e.is_public ? c.blue : c.muted}
            />
            <T
              style={{
                fontWeight: "600",
                fontSize: 13,
                color: e.is_public ? c.blue : c.muted,
              }}
            >
              {e.is_public ? "Public" : "Private"}
            </T>
          </Pressable>
          <View style={s.row}>
            <ButtonIcon name="edit-2" label="Edit entry" onPress={edit} />
            {e.is_public && (
              <ButtonIcon
                name="share"
                label="Share entry"
                onPress={() =>
                  Share.share({ message: me.profile_url + "/" + e.id }).catch(
                    error,
                  )
                }
              />
            )}
          </View>
        </View>
      </View>
    </View>
  );
}
