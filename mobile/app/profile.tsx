import { useState } from "react";
import { View, Pressable, Share, Alert } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useSession, error } from "../src/session";
import { api, pickPhoto, cleanLocal, upload } from "../src/api";
import {
  Action,
  Bar,
  T,
  Screen,
  Reminder,
  Picture,
  s,
  Field,
  usePalette,
  Icon,
  ButtonIcon,
} from "../src/ui";

export default function Profile() {
  const { me, reload, exit } = useSession(),
    c = usePalette();
  const [name, setName] = useState(me!.display_name),
    [bio, setBio] = useState(me!.bio);
  const [avatar, setAvatar] = useState(me!.avatar_url),
    [banner, setBanner] = useState(me!.banner_url);
  const [time, change] = useState(me!.reminder_time),
    [busy, working] = useState(false);
  const [copied, copy] = useState(false);
  if (!me) return null;
  const link = me.profile_url;
  async function save() {
    working(true);
    try {
      const avatar_url = avatar ? await upload(avatar) : null;
      const banner_url = banner ? await upload(banner) : null;
      await api("/me", "PATCH", {
        display_name: name,
        bio,
        avatar_url,
        banner_url,
        reminder_time: time,
      });
      setAvatar(avatar_url);
      setBanner(banner_url);
      cleanLocal([avatar, banner]);
      await reload(true);
      Alert.alert("Profile saved");
    } catch (e) {
      error(e);
    } finally {
      working(false);
    }
  }
  function choose(top: boolean) {
    pickPhoto()
      .then((uri) => {
        if (!uri) return;
        cleanLocal([top ? banner : avatar]);
        if (top) setBanner(uri);
        else setAvatar(uri);
      })
      .catch(error);
  }
  function remove() {
    Alert.alert(
      "Delete your account?",
      "All entries, photos and your public profile will be permanently removed.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          onPress: () => exit(true).catch(error),
        },
      ],
    );
  }
  return (
    <Screen scroll>
      <Bar title="Profile & settings">
        <Action
          label="Save"
          plain
          onPress={save}
          disabled={!name.trim() || busy}
        />
      </Bar>
      <Pressable
        disabled={busy}
        accessibilityLabel="Change banner"
        onPress={() => choose(true)}
        style={{ height: 144, backgroundColor: c.soft }}
      >
        {banner && <Picture uri={banner} />}
        <View
          style={{
            position: "absolute",
            right: 14,
            top: 14,
            padding: 9,
            borderRadius: 22,
            backgroundColor: "#172942aa",
          }}
        >
          <Icon name="camera" color="white" />
        </View>
      </Pressable>
      <View style={[s.pad, { paddingTop: 0 }]}>
        <View style={s.spread}>
          <Pressable
            disabled={busy}
            accessibilityLabel="Change avatar"
            onPress={() => choose(false)}
            style={{
              marginTop: -45,
              borderWidth: 4,
              borderColor: c.paper,
              borderRadius: 56,
            }}
          >
            <Picture size={92} round label={name} uri={avatar} />
            <View
              style={{
                position: "absolute",
                bottom: 0,
                right: 0,
                backgroundColor: c.soft,
                padding: 6,
                borderRadius: 20,
              }}
            >
              <Icon name="camera" size={16} />
            </View>
          </Pressable>
          <View style={s.row}>
            <ButtonIcon
              label="Copy profile link"
              name={copied ? "check" : "link"}
              onPress={() =>
                Clipboard.setStringAsync(link)
                  .then(() => copy(true))
                  .catch(error)
              }
            />
            <Action
              label="Share profile"
              plain
              icon="share"
              onPress={() => Share.share({ message: link }).catch(error)}
            />
          </View>
        </View>
        <View style={{ gap: 6 }}>
          <T style={s.heading}>{name}</T>
          <T style={{ color: c.muted }}>@{me.handle}</T>
          {!!bio && <T style={{ marginTop: 6 }}>{bio}</T>}
          <View style={[s.row, { marginTop: 6 }]}>
            <Icon name="book-open" size={16} />
            <T style={s.small}>{me.entry_count} entries</T>
            <Icon name="zap" size={16} color={c.blue} />
            <T style={s.small}>{me.streak}-day streak</T>
          </View>
        </View>
        <T style={[s.small, { color: c.muted }]}>
          Visitors see only public entries and public writing days.
        </T>
        <T style={s.name}>Display name</T>
        <Field value={name} onChangeText={setName} maxLength={64} />
        <T style={s.name}>Bio</T>
        <Field
          value={bio}
          onChangeText={setBio}
          multiline
          maxLength={280}
          placeholder="A little about you"
        />
        <Reminder value={time} change={change} />
        <Action
          label="Save changes"
          onPress={save}
          disabled={busy || !name.trim()}
        />
        <View style={s.spread}>
          <Action plain label="Sign out" onPress={() => exit().catch(error)} />
          <Action plain danger label="Delete account" onPress={remove} />
        </View>
      </View>
    </Screen>
  );
}
