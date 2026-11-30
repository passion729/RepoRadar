import { cleanup, Scroll, signal, View, type JSX } from "nsh";
import { Btn, Choice, Field, Label, bg, line, surface, color, muted } from "./controls";
import { Glyph, type GlyphName } from "./visuals";
import { Switch, Button } from "nsh/base";
import { data } from "./store";
import {
  scopes,
  account,
  accountError,
  activationCode,
  auth as authorize,
  cliAccount,
  fonts as loadFonts,
  message,
  prefs,
  report,
  setPref,
  updateOptions,
  updateOption,
  checkUpdates,
} from "./services";

type BoolPref =
  | "doneAfterReply"
  | "showMenuBarIcon"
  | "notifyPushFailed"
  | "notifyReviews"
  | "notifyMentions"
  | "notifyDeployments";
function Setting(p: { label: string; enabled: boolean; change: () => void; disabled?: boolean }) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        paddingVertical: 5,
      }}
    >
      <Label text={p.label} />
      <Switch accessibilityLabel={p.label} checked={p.enabled} disabled={p.disabled} onChange={p.change} />
    </View>
  );
}
function BoolSetting(p: { label: string; name: BoolPref }) {
  return (
    <Setting
      label={p.label}
      enabled={prefs()[p.name]}
      change={() => report(setPref(p.name, !prefs()[p.name]))}
    />
  );
}
function NumberSetting(p: {
  name: "fontSize" | "refreshMinutes" | "autoReadSeconds" | "lookbackDays";
  label: string;
  unit: string;
  values: number[];
}) {
  const display = (n: number) => (n === 0 ? "Never" : n + " " + p.unit);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
      <Label text={p.label} />
      <Choice
        label={p.label}
        value={display(prefs()[p.name])}
        options={p.values.map(display)}
        change={(s) =>
          report(
            setPref(
              p.name,
              p.values.find((n) => display(n) === s)!,
            ),
          )
        }
      />
    </View>
  );
}
function Group(p: { title: string; children?: JSX.Element }) {
  return (
    <View style={{ gap: 7 }}>
      <Label text={p.title} bold />
      <View
        style={{
          backgroundColor: surface(),
          borderRadius: 10,
          borderWidth: 1,
          borderColor: line(),
          paddingHorizontal: 14,
          paddingVertical: 12,
          gap: 10,
        }}
      >
        {p.children}
      </View>
    </View>
  );
}
export const settingsTab = signal("General");
export function Settings() {
  const tab = settingsTab,
    token = signal(""),
    cli = signal(""),
    code = activationCode,
    feedback = signal(""),
    working = signal(false);
  const fonts = signal<string[]>([]),
    updates = updateOptions;
  report(loadFonts().then((v) => fonts.set(v)));
  report(cliAccount().then((v) => cli.set(v)));
  cleanup(() => {
    if (code()) void authorize("cancel");
  });
  async function auth(op: string) {
    if (working()) return;
    working.set(true);
    feedback.set("");
    try {
      await authorize(op, token());
      token.set("");
    } catch (e) {
      feedback.set(message(e));
    } finally {
      working.set(false);
    }
  }
  function update(opt: "checks" | "installs") {
    report(updateOption(opt, !updates()[opt]));
  }
  function fontRow(label: string, key: "fontFamily" | "monoFontFamily") {
    return (
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Label text={label} />
        <Choice
          label={label}
          value={prefs()[key] || "System"}
          options={["System", ...fonts()]}
          change={(s) => report(setPref(key, s === "System" ? "" : s))}
        />
      </View>
    );
  }
  return (
    <View style={{ flex: 1, backgroundColor: bg() }}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "center",
          gap: 6,
          paddingVertical: 9,
          borderBottomWidth: 1,
          borderColor: line(),
        }}
      >
        {(
          [
            ["Account", "person"],
            ["General", "settings"],
            ["Appearance", "appearance"],
          ] as [string, GlyphName][]
        ).map(([label, icon]) => (
          <Button
            accessibilityLabel={label}
            selected={tab() === label}
            onPress={() => tab.set(label)}
            style={{
              alignItems: "center",
              gap: 4,
              paddingVertical: 6,
              paddingHorizontal: 12,
              borderRadius: 10,
              backgroundColor: tab() === label ? line() : "transparent",
            }}
          >
            <Glyph name={icon} size={21} paint={tab() === label ? color("blue") : muted()} />
            <Label text={label} offset={-2} tone={tab() === label ? "blue" : undefined} />
          </Button>
        ))}
      </View>
      <Scroll style={{ flex: 1 }} contentStyle={{ padding: 20, gap: 14 }}>
        {tab() === "Account" ? (
          <View style={{ gap: 12 }}>
            <Group title="GitHub account">
              <Label
                text={
                  account().signedIn
                    ? "Signed in as @" + (data().login || "…")
                    : "Sign in to see your repositories, notifications and workflows."
                }
              />
              {account().signedIn && (
                <Label
                  text={
                    "Account from " + (account().source === "githubCLI" ? "GitHub CLI" : "macOS Keychain")
                  }
                  dim
                />
              )}
              {!!scopes()?.length && <Label text={"Permissions · " + scopes()!.join(", ")} dim offset={-1} />}
              {!!code() && (
                <View style={{ gap: 5 }}>
                  <Label text="Enter this code on GitHub" dim />
                  <Label text={code()} mono bold offset={8} />
                  <Btn title="Cancel authorization" click={() => void auth("cancel")} />
                </View>
              )}
              {!!cli() && (
                <Btn
                  title={"Use GitHub CLI account (@" + cli() + ")"}
                  click={() => void auth("cli")}
                  disabled={working()}
                />
              )}
              <Btn
                title="Sign in with GitHub…"
                primary
                click={() => void auth("device")}
                disabled={working() || !!code()}
              />
            </Group>
            <Group title="Personal access token">
              <Field
                label="GitHub token"
                value={token()}
                change={token.set}
                secure
                submit={() => {
                  if (token().trim()) void auth("token");
                }}
              />
              <Btn
                title="Save token"
                disabled={!token().trim() || working()}
                click={() => void auth("token")}
              />
              {account().signedIn && <Btn title="Sign out" danger click={() => void auth("signOut")} />}
            </Group>
            {!!(feedback() || accountError()) && <Label text={feedback() || accountError()} tone="red" />}
          </View>
        ) : tab() === "Appearance" ? (
          <View style={{ gap: 12 }}>
            <Group title="Typography">
              {fontRow("Interface font", "fontFamily")}
              {fontRow("Monospaced font", "monoFontFamily")}
              <NumberSetting
                name="fontSize"
                label="Text size"
                unit="pt"
                values={[10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20]}
              />
            </Group>
            <Group title="Preview">
              <Label text="CI workflow run failed on main" bold />
              <Label text="octocat/hello-world · 2 min ago" dim />
              <Label text="feature/dependency-graph" mono />
              <Btn
                title="Restore defaults"
                click={() =>
                  report(
                    Promise.all([
                      setPref("fontFamily", ""),
                      setPref("monoFontFamily", ""),
                      setPref("fontSize", 13),
                    ]),
                  )
                }
              />
            </Group>
          </View>
        ) : (
          <View style={{ gap: 16 }}>
            <Group title="Synchronization">
              <NumberSetting
                name="refreshMinutes"
                label="Refresh repositories every"
                unit="min"
                values={[1, 2, 5, 10, 15, 30, 60]}
              />
              <NumberSetting
                name="lookbackDays"
                label="Include repositories pushed within"
                unit="days"
                values={[7, 14, 30, 90, 365]}
              />
            </Group>
            <Group title="Notifications">
              {(
                [
                  ["notifyPushFailed", "Your push fails on the default branch"],
                  ["notifyReviews", "Someone requests your review"],
                  ["notifyMentions", "Someone mentions you"],
                  ["notifyDeployments", "A deployment waits for your approval"],
                ] as [BoolPref, string][]
              ).map(([name, label]) => (
                <BoolSetting name={name} label={label} />
              ))}
              <BoolSetting name="showMenuBarIcon" label="Show RepoRadar in the menu bar" />
              <NumberSetting
                name="autoReadSeconds"
                label="Mark as read after viewing"
                unit="sec"
                values={[0, 1, 2, 3, 5, 10, 30]}
              />
              <BoolSetting name="doneAfterReply" label="Mark a thread done after replying" />
            </Group>
            <Group title="Excluded repositories and owners">
              {!prefs().excludedRepos.length && !prefs().excludedOwners.length && <Label text="None" dim />}
              {(["excludedRepos", "excludedOwners"] as const).map((key) =>
                prefs()[key].map((v) => (
                  <Btn
                    title={"Watch " + v + " again"}
                    click={() =>
                      report(
                        setPref(
                          key,
                          prefs()[key].filter((s) => s !== v),
                        ),
                      )
                    }
                  />
                )),
              )}
            </Group>
            <Group title={"Updates · " + updates().version}>
              <Setting
                label="Check for updates automatically"
                enabled={updates().checks}
                disabled={!updates().available}
                change={() => update("checks")}
              />
              <Setting
                label="Download and install automatically"
                enabled={updates().installs}
                disabled={!updates().available || !updates().checks}
                change={() => update("installs")}
              />
              <Btn
                title="Check for updates…"
                disabled={!updates().available}
                click={() => report(checkUpdates())}
              />
            </Group>
          </View>
        )}
      </Scroll>
    </View>
  );
}
