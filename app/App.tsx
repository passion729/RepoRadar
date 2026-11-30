import { cleanup, effect, mount, Notifications, Scroll, View, Text } from "nsh";
import { Application, currentWindow, Menu, Tray, Window, type MenuItem } from "nsh/desktop";
import { Workspace } from "./Workspace";
import { Settings, settingsTab } from "./Settings";
import { LogPane } from "./Run";
import { Btn, Heading, Label, bg, navigationGlass, line, font, ink } from "./controls";
import {
  account,
  checkUpdates,
  desktop,
  initialize,
  loadUpdates,
  prefs,
  report,
  setDesktopRouter,
} from "./services";
import { operations, start, traySnapshot, watch } from "./store";
import { Glyph, Tool, RepoSquare } from "./visuals";
import { pages, type Job, type Item } from "./domain";
import { command, dispatchNavigation } from "./commands";
import trayIcon from "./icons/radar.svg";

function TrayPanel() {
  const info = traySnapshot;
  function row(i: Item) {
    return (
      <View
        role="button"
        accessibilityLabel={i.title}
        onPress={() => desktop("navigate", { item: i.id })}
        hoverStyle={{ backgroundColor: line() }}
        style={{
          flexDirection: "row",
          gap: 8,
          alignItems: "center",
          paddingVertical: 6,
          paddingHorizontal: 4,
          borderRadius: 8,
        }}
      >
        <RepoSquare repo={i.repo} />
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Label text={i.title} bold lines={1} />
          <Label text={i.repo + " · " + i.status} dim lines={1} offset={-2} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ ...navigationGlass, flex: 1 }}>
      <Scroll style={{ flex: 1 }} contentStyle={{ padding: 15, gap: 7 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Glyph name="Now" size={20} paint="#7773ef" />
          <Text style={{ ...font(4), color: ink(), fontWeight: "700", flex: 1 }}>RepoRadar</Text>
          <Tool name="settings" label="Settings…" click={() => desktop("settings")} />
        </View>
        <View
          style={{
            flexDirection: "row",
            gap: 6,
            paddingVertical: 5,
            borderBottomWidth: 1,
            borderColor: line(),
          }}
        >
          {(
            [
              ["Reviews", info().reviews, "Pull Requests", "Waiting on you"],
              ["Failing", info().failing, "Actions", "Failing"],
              ["Unread", info().unread, "Inbox", "Unread"],
            ] as const
          ).map(([title, count, page, filter]) => (
            <View
              role="button"
              accessibilityLabel={title}
              onPress={() => desktop("navigate", { page, filter })}
              style={{ flex: 1, padding: 5 }}
            >
              <Label text={String(count)} bold offset={7} tone={title === "Failing" ? "red" : "blue"} />
              <Label text={title} dim offset={-1} />
            </View>
          ))}
        </View>
        <Heading text="Needs you" />
        {!info().items.length && <Label text="All clear" dim />}
        {info().items.map(row)}
        <Heading text="Running now" />
        {!info().runs.length && <Label text="No active runs" dim />}
        {info().runs.map(row)}
        {!!info().running && (
          <Btn title={info().watching ? "Stop watching runs" : "Notify me when these finish"} click={watch} />
        )}
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Btn title="Open RepoRadar" primary click={() => desktop("navigate", { page: "Now" })} />
        </View>
      </Scroll>
    </View>
  );
}

function Main() {
  const main = currentWindow();
  main.on("closePress", () => main.hide());
  Application.setQuitMode("explicit");
  Application.on("reopen", () => main.focus());
  setDesktopRouter((op, a) => {
    Window.get("tray")?.close();
    if (op === "settings") {
      settingsTab.set(String(a.tab || "Account"));
      Window.open(Settings, {
        id: "settings",
        title: "Settings",
        defaultSize: { width: 520, height: 540 },
        minSize: { width: 500, height: 380 },
        restoreBounds: true,
      });
    } else if (op === "log") {
      const job = a.job as Job,
        repo = String(a.repo),
        session = account().session;
      Window.open(
        () => (
          <View style={{ flex: 1, backgroundColor: bg() }}>
            {account().signedIn && session === account().session && (
              <LogPane standalone repo={repo} job={job} />
            )}
          </View>
        ),
        {
          id: "log-" + job.id,
          title: job.name,
          defaultSize: { width: 880, height: 630 },
          restoreBounds: true,
        },
      );
    } else if (op === "navigate") {
      main.focus();
      dispatchNavigation(a);
    }
  });
  const action = (label: string, key: string, name: string): MenuItem => ({
    label,
    shortcut: key,
    disabled: !main.state()?.focused,
    onSelect: () => {
      if (main.state()?.focused) command(name);
    },
  });
  effect(() =>
    Menu.setApplicationMenu([
      {
        label: "RepoRadar",
        submenu: [
          { role: "about" },
          { label: "Settings…", shortcut: "mod+,", onSelect: () => desktop("settings") },
          { label: "Check for Updates…", onSelect: () => report(checkUpdates()) },
          { type: "separator" },
          { role: "hide" },
          { role: "quit" },
        ],
      },
      {
        label: "Edit",
        submenu: [
          operations().some((o) => !o.sending)
            ? action("Undo last action", "mod+z", "undo")
            : { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      {
        label: "View",
        submenu: [
          ...pages.map((p, i) => action(p, "mod+" + (i + 1), p)),
          action("Refresh", "mod+r", "refresh"),
          action("Search or jump to…", "mod+k", "search"),
          action("Find…", "mod+f", "search"),
          action("Running and health", "mod+alt+i", "inspector"),
          action("Zoom in", "mod+plus", "zoomIn"),
          action("Zoom out", "mod+minus", "zoomOut"),
        ],
      },
      {
        label: "Actions",
        submenu: [
          action("Open in GitHub", "mod+o", "browser"),
          action("Copy link", "mod+shift+c", "copy"),
          action("Mark as read", "mod+shift+u", "read"),
          action("Done", "mod+ctrl+a", "done"),
          action("Re-run failed jobs", "mod+shift+r", "rerun"),
          action("Re-run all jobs", "mod+alt+r", "rerunAll"),
          action("Cancel run…", "mod+.", "cancel"),
          action("Squash and merge…", "mod+shift+m", "merge"),
          action("Submit", "mod+enter", "submit"),
        ],
      },
      {
        label: "Window",
        submenu: [
          { label: "Open RepoRadar", shortcut: "mod+0", onSelect: () => main.focus() },
          { role: "minimize" },
          { role: "zoom" },
          { role: "close" },
        ],
      },
    ]),
  );
  effect(() => {
    const info = traySnapshot();
    if (!prefs().showMenuBarIcon) {
      Tray.set(null);
      return;
    }
    Tray.set({
      icon: trayIcon,
      tooltip: "RepoRadar · " + info.count + " need you",
      title: info.failing ? [{ text: " " + info.failing, color: "#d84246" }] : [],
      onClick: (e) => {
        const previous = Window.get("tray");
        if (previous) {
          previous.close();
          return;
        }
        const b = e.bounds;
        Window.open(TrayPanel, {
          id: "tray",
          kind: "popup",
          transparent: true,
          backdrop: "popover",
          title: "RepoRadar",
          closeOnBlur: true,
          closeOnEscape: true,
          defaultSize: { width: 370, height: 460 },
          defaultPosition: b
            ? { x: b.origin.x + b.size.width - 370, y: b.origin.y + b.size.height }
            : "center",
        });
      },
      menu: [
        { label: "Open RepoRadar", onSelect: () => main.focus() },
        { label: "Settings…", onSelect: () => desktop("settings") },
        { role: "quit" },
      ],
    });
  });
  Notifications.on("press", (e) => desktop("navigate", { item: e.id }));
  report(initialize().then(loadUpdates));
  effect(() => {
    if (account().signedIn)
      report(
        Notifications.permission().then(async (permission) => {
          if (permission === "default") await Notifications.requestPermission();
        }),
      );
  });
  start();
  const updates = setInterval(() => report(checkUpdates(true)), 3600000);
  cleanup(() => {
    clearInterval(updates);
    Tray.set(null);
  });
  return <Workspace />;
}
mount(() => (
  <Window
    id="main"
    titleBar={{ style: "hidden", height: 52, controlsOffset: { x: 18, y: 19 } }}
    title="RepoRadar"
    transparent
    backdrop="sidebar"
    closeOnPress={false}
    restoreBounds
    minSize={{ width: 960, height: 520 }}
    defaultSize={{ width: 1250, height: 790 }}
  >
    {Main}
  </Window>
));
