import { runGlyph } from "./icons";
import {
  windowSize,
  Overlay,
  untracked,
  computed,
  effect,
  List,
  Scroll,
  signal,
  Text,
  View,
  type ListRef,
} from "nsh";
import { Button, ResizablePanel, ResizablePanelGroup } from "nsh/base";
import { Menu } from "nsh/desktop";
import {
  Btn,
  Empty,
  Field,
  Heading,
  Label,
  bg,
  color,
  font,
  Strip,
  muted,
  dark,
  ink,
  line,
  selected,
  surface,
} from "./controls";
import {
  age,
  tone,
  checks,
  matches,
  noteItem,
  pages,
  pullItem,
  runItem,
  runKey,
  passRate,
  type Item,
  type Page,
  type Repo,
} from "./domain";
import {
  account,
  api,
  desktop,
  error,
  initialized,
  prefs,
  rate,
  report,
  repositories,
  setPref,
  writable,
} from "./services";
import {
  allQueue,
  allWorkflows,
  busy,
  clock,
  commit,
  data,
  done,
  enqueue,
  expandedBots,
  filter,
  filters,
  filteredCount,
  groupedByRepo,
  history,
  inspector,
  items,
  lastSync,
  loadHistory,
  markRead,
  morePassing,
  mute,
  navigate,
  notes,
  openItem,
  operations,
  page,
  pageCount,
  pulls,
  query,
  refresh,
  rows,
  scope,
  select,
  selection,
  sheet,
  snooze,
  step,
  undo,
  watch,
} from "./store";
import { branchHistory, Inspector, Metrics } from "./Dashboard";
import { Chip, Glyph, Tool, RunStrip, RepoSquare, shortRepo, tint, type GlyphName } from "./visuals";
import { Conversation } from "./Conversation";
import { PullPage } from "./Pull";
import { RunPage } from "./Run";
import { resource } from "./detailData";
import { command, listen, onNavigate } from "./commands";

const navColors: Record<Page, string> = {
  Now: "#7773ef",
  Inbox: "#288af5",
  "Pull Requests": "#9868e4",
  Actions: "#e5484d",
};
const expandedQueue = signal(true);
function NavRow(p: {
  label: string;
  repo?: string;
  count?: number;
  current?: boolean;
  depth?: number;
  click: () => void;
  context?: () => void;
}) {
  const dest = () => (pages.includes(p.label as Page) ? (p.label as Page) : undefined);
  return (
    <View
      role="button"
      accessibilityLabel={p.label}
      accessibilityState={{ selected: p.current }}
      onPress={p.click}
      onContextMenu={() => p.context?.()}
      hoverStyle={{ backgroundColor: line() }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        height: p.depth ? 28 : 32,
        paddingLeft: p.depth ? 26 + p.depth * 9 : 8,
        paddingRight: 8,
        borderRadius: 9,
        backgroundColor: p.current ? line() : "transparent",
      }}
    >
      {p.repo ? (
        <RepoSquare repo={p.repo} />
      ) : dest() && !p.depth ? (
        <Glyph name={dest()!} paint={navColors[dest()!]} size={17} />
      ) : null}
      <Text
        style={{
          ...font(),
          color: ink(),
          fontWeight: p.current ? "600" : "400",
          flex: 1,
          minWidth: 0,
          numberOfLines: 1,
        }}
      >
        {p.repo ? shortRepo(p.repo) : p.label}
      </Text>
      {p.repo ? (
        <RunStrip compact runs={branchHistory().get(p.repo) ?? []} count={6} height={12} />
      ) : (
        !!p.count && (
          <Chip
            text={p.count > 99 ? "99+" : String(p.count)}
            solid={p.label === "Actions" || p.label === "Now"}
            tone={p.label === "Actions" ? "red" : p.label === "Now" ? "blue" : "neutral"}
          />
        )
      )}
    </View>
  );
}
function Destinations(p: { repo: string }) {
  return (
    <View>
      {pages.map((v) => (
        <View>
          <NavRow
            label={v}
            count={pageCount(v, p.repo)}
            current={v === page() && p.repo === scope()}
            depth={p.repo ? 1 : 0}
            click={() => navigate(v, p.repo)}
          />
          {v === "Pull Requests" &&
            v === page() &&
            p.repo === scope() &&
            filters[v].map((f) => (
              <NavRow
                label={f}
                count={filteredCount(v, f, p.repo)}
                current={filter()[v] === f}
                depth={p.repo ? 2 : 1}
                click={() => navigate(v, p.repo, f)}
              />
            ))}
        </View>
      ))}
    </View>
  );
}
function pin(repo: string) {
  const pins = prefs().pinnedRepos;
  report(setPref("pinnedRepos", pins.includes(repo) ? pins.filter((r) => r !== repo) : [...pins, repo]));
}
function pinMenu(repo: string) {
  const arr = prefs().pinnedRepos,
    i = arr.indexOf(repo);
  function move(by: number) {
    const next = [...arr];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    report(setPref("pinnedRepos", next));
  }
  Menu.popup([
    { label: "Open on GitHub", onSelect: () => desktop("open", { url: "https://github.com/" + repo }) },
    { label: "Move up", disabled: i === 0, onSelect: () => move(-1) },
    { label: "Move down", disabled: i === arr.length - 1, onSelect: () => move(1) },
    { label: "Remove from sidebar", onSelect: () => pin(repo) },
  ]);
}
function Sidebar(p: { toggle: () => void }) {
  const synced = () =>
    busy()
      ? "Syncing…"
      : error()
        ? "Sync status"
        : lastSync()
          ? clock() - lastSync() < 60000
            ? "Live · just synced"
            : "Live · synced " + age(new Date(lastSync()).toISOString(), clock()) + " ago"
          : "Sync status";
  return (
    <View style={{ flex: 1, backgroundColor: dark() ? "rgba(40,40,45,0.95)" : "rgba(236,237,242,0.96)" }}>
      <View
        desktop={{ windowDrag: true }}
        style={{ height: 52, paddingRight: 9, alignItems: "flex-end", justifyContent: "center" }}
      >
        <Tool name="sidebar" label="Toggle sidebar" click={p.toggle} />
      </View>
      <Scroll style={{ flex: 1 }} contentStyle={{ paddingHorizontal: 10, gap: 2 }}>
        <Destinations repo="" />
        <View
          style={{
            marginTop: 18,
            paddingLeft: 8,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <Label text="Repositories" bold dim offset={-2} />
          <Tool name="plus" label="Add repository…" click={() => sheet.set("Repositories")} />
        </View>
        {prefs().pinnedRepos.map((repo) => (
          <View>
            <NavRow
              repo={repo}
              label={repo}
              current={scope() === repo}
              click={() => navigate(page(), repo)}
              context={() => pinMenu(repo)}
            />
            {scope() === repo && <Destinations repo={repo} />}
          </View>
        ))}
      </Scroll>
      <View
        role="button"
        accessibilityLabel="Sync status"
        onPress={() => sheet.set("Sync status")}
        style={{ padding: 14, gap: 6 }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <View
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              backgroundColor: error() ? "#e5484d" : busy() ? "#eaa125" : "#2da44e",
            }}
          />
          <Label text={synced()} offset={-2} dim />
        </View>
        {rate() && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <View style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: line() }}>
              <View
                style={{
                  width: (Math.min(100, (100 * rate()!.remaining) / (rate()!.limit || 1)) +
                    "%") as `${number}%`,
                  height: 4,
                  borderRadius: 2,
                  backgroundColor: muted(),
                }}
              />
            </View>
            <Label
              text={rate()!.remaining.toLocaleString() + " / " + rate()!.limit.toLocaleString()}
              dim
              offset={-2}
            />
          </View>
        )}
      </View>
    </View>
  );
}
function Filters(p: { page: Page }) {
  return (
    <Strip
      values={filters[p.page]}
      value={filter()[p.page]}
      change={(f) => navigate(p.page, scope(), f)}
      count={(f) => filteredCount(p.page, f)}
    />
  );
}
function ActionFilters(p: { compact: boolean }) {
  const current = () => filter().Actions;
  const choose = (value: string) => navigate("Actions", scope(), value);
  const counts = computed(() =>
    Object.fromEntries(filters.Actions.map((value) => [value, filteredCount("Actions", value)])),
  );
  return (
    <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 0 }}>
      {p.compact ? (
        <Btn
          title={current() + "  " + counts()[current()]}
          label={"Filter, " + current()}
          trailingIcon="dropdown"
          click={() =>
            Menu.popup(
              filters.Actions.map((value) => ({
                label: value + "  " + counts()[value],
                checked: current() === value,
                onSelect: () => choose(value),
              })),
            )
          }
        />
      ) : (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            padding: 2,
            borderRadius: 9,
            backgroundColor: surface(),
          }}
        >
          {filters.Actions.map((value) => (
            <Button
              accessibilityLabel={
                value + ", " + counts()[value] + (counts()[value] === 1 ? " workflow" : " workflows")
              }
              selected={current() === value}
              onPress={() => choose(value)}
              focusVisibleStyle={{ borderColor: color("blue") }}
              hoverStyle={{ backgroundColor: line() }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 5,
                height: Math.max(26, font().fontSize + 9),
                paddingHorizontal: 9,
                borderRadius: 7,
                borderWidth: 1,
                borderColor: current() === value ? line() : "transparent",
                backgroundColor: current() === value ? (dark() ? "#505056" : "#ffffff") : "transparent",
              }}
            >
              <Text
                style={{
                  ...font(-1),
                  fontWeight: current() === value ? "600" : "400",
                  color: current() === value ? ink() : muted(),
                }}
              >
                {value}
              </Text>
              <Text
                style={{
                  ...font(-2),
                  color: value === "Failing" && counts()[value] > 0 ? color("red") : muted(),
                }}
              >
                {counts()[value]}
              </Text>
            </Button>
          ))}
        </View>
      )}
    </View>
  );
}
const pullIndicators = [
  ["check", "checks"],
  ["person", "reviews"],
  ["merge", "mergeable"],
] as const;
const runIndicators = [
  ["check", "passed"],
  ["failure", "failed"],
  ["running", "running"],
  ["clock", "waiting"],
] as const;
function Footer() {
  const hints = () =>
    page() === "Now"
      ? [
          ["J K", "move"],
          ["E", "done"],
          ["S", "snooze"],
          ["↵", "expand"],
        ]
      : page() === "Inbox"
        ? [
            ["E", "done"],
            ["S", "snooze"],
            ["⇧⌘U", "read"],
            ["M", "mute"],
          ]
        : [];
  return (
    <View
      style={{
        height: 34,
        borderTopWidth: 1,
        borderColor: line(),
        paddingHorizontal: 12,
        flexDirection: "row",
        gap: 10,
        alignItems: "center",
      }}
    >
      {hints().map(([key, name]) => (
        <View style={{ flexDirection: "row", gap: 3, alignItems: "center" }}>
          <Text
            style={{
              ...font(-3),
              color: muted(),
              backgroundColor: line(),
              paddingHorizontal: 4,
              borderRadius: 4,
            }}
          >
            {key}
          </Text>
          <Label text={name} dim offset={-3} />
        </View>
      ))}
      {page() === "Now" ? (
        <View style={{ flex: 1, alignItems: "flex-end" }}>
          <Label text="Sorted by urgency, then age" offset={-3} dim lines={1} />
        </View>
      ) : (
        !hints().length &&
        (page() === "Pull Requests" ? pullIndicators : runIndicators).map(([icon, title]) => (
          <View style={{ flexDirection: "row", gap: 3, alignItems: "center" }}>
            <Glyph name={icon} size={12} paint={muted()} />
            <Label text={title} dim offset={-2} />
          </View>
        ))
      )}
    </View>
  );
}
function ItemRow(p: { item: Item }) {
  const i = () => p.item;
  const pull = () => (i().target.kind === "pull" ? pulls().find((v) => v.id === i().target.id) : undefined);
  const workflow = () =>
    page() === "Actions" ? allWorkflows().find((w) => String(w.primary.id) === i().target.id) : undefined;
  const strip = () => {
    const w = workflow();
    return w
      ? (
          history()[w.key] ??
          data()
            .runs.filter((r) => runKey(r) === w.key)
            .sort((a, b) => a.created_at.localeCompare(b.created_at))
        ).slice(-20)
      : [];
  };
  const pass = computed(() => passRate(strip()));
  const isSelected = () =>
    selection()?.id === i().id ||
    (!!workflow() &&
      selection()?.target.kind === "run" &&
      strip().some((r) => String(r.id) === selection()?.target.id));
  function menu() {
    const item = i();
    Menu.popup([
      { label: "Open in GitHub", onSelect: () => desktop("open", { url: item.url }) },
      { label: "Copy link", onSelect: () => desktop("copy", { text: item.url }) },
      {
        label: "Add to sidebar",
        disabled: prefs().pinnedRepos.includes(item.repo),
        onSelect: () => pin(item.repo),
      },
      ...(item.target.kind === "thread"
        ? [
            { label: "Mark read", disabled: !writable(true), onSelect: () => report(markRead(item)) },
            { label: "Mute thread", disabled: !writable(true), onSelect: () => mute(item) },
          ]
        : []),
      ...(["Now", "Inbox"].includes(page())
        ? [
            { label: "Done", onSelect: () => done(item) },
            {
              label: "Snooze…",
              onSelect: () => {
                select(item, false);
                sheet.set("Snooze");
              },
            },
          ]
        : []),
    ]);
  }

  const selectedRow = () => isSelected();
  const reason = () =>
    p.item.tier === 1
      ? "Your push failed"
      : p.item.tier === 2
        ? "Approval needed"
        : p.item.status === "Ready"
          ? "Ready to merge"
          : p.item.status;
  const icon = (): GlyphName =>
    p.item.target.kind === "pull"
      ? p.item.status === "Ready"
        ? "merge"
        : "Pull Requests"
      : p.item.target.kind === "run"
        ? p.item.tier === 2
          ? "approval"
          : runGlyph(p.item.status)
        : p.item.tier === 5
          ? "mention"
          : "Inbox";
  const meta = () =>
    p.item.repo +
    (p.item.target.number ? " #" + p.item.target.number : "") +
    (p.item.author ? " · " + (p.item.author === data().login ? "your pull request" : p.item.author) : "");
  const thread = () => data().notes.find((n) => n.id === p.item.target.id);
  const rowStyle = () => ({
    borderRadius: 12,
    marginHorizontal: 2,
    marginVertical: 1,
    backgroundColor: selectedRow() ? selected() : "transparent",
    borderWidth: 1,
    borderColor: selectedRow() ? "rgba(60,141,241,0.32)" : "transparent",
  });
  const queueTools = () => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      <Tool name="external" label="Open full page" click={() => openItem(p.item)} />
      <Btn title="Snooze…" click={() => sheet.set("Snooze")} />
      <Btn title="Done" click={() => done(p.item)} />
    </View>
  );
  function choose() {
    if (page() === "Now") {
      expandedQueue.set(selectedRow() ? !expandedQueue() : true);
    }
    select(p.item);
  }
  return (
    <View style={rowStyle()}>
      <View
        role="button"
        accessibilityLabel={p.item.title}
        accessibilityState={{ selected: selectedRow() }}
        onPress={choose}
        onContextMenu={menu}
        hoverStyle={{ backgroundColor: line() }}
        style={{ paddingHorizontal: 11, paddingVertical: 8, gap: 5, borderRadius: 12 }}
      >
        {page() === "Now" ? (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 36 }}>
            <View
              style={{
                width: 32,
                height: 32,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: tint(p.item.tone),
              }}
            >
              <Glyph name={icon()} paint={color(p.item.tone)} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Label text={p.item.title} bold lines={1} />
              <Label text={meta()} dim offset={-1} lines={1} />
            </View>
            <View style={{ alignItems: "flex-end", gap: 3 }}>
              <Chip text={reason()} tone={p.item.tone} />
              <Label text={age(p.item.time, clock())} dim offset={-2} />
            </View>
          </View>
        ) : page() === "Pull Requests" && pull() ? (
          <View style={{ gap: 5 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Text style={{ ...font(-1), color: muted(), flex: 1, numberOfLines: 1 }}>
                {p.item.repo + " #" + p.item.target.number}
              </Text>
              <Label text={age(pull()!.createdAt, clock())} dim offset={-2} />
            </View>
            <Label text={p.item.title} bold lines={2} />
            <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
              {[
                checks(pull()!),
                pull()!.reviewDecision || "",
                pull()!.mergeable === "CONFLICTING"
                  ? "failure"
                  : pull()!.mergeable === "MERGEABLE"
                    ? "success"
                    : "",
              ].map((state, index) => (
                <Glyph name={pullIndicators[index][0]} size={13} paint={color(tone(state))} />
              ))}
              <Text style={{ ...font(-2), color: muted(), flex: 1, numberOfLines: 1 }}>
                {pull()!.mergeable === "CONFLICTING" ? "Conflicts" : p.item.status}
              </Text>
              <Label text={"+" + pull()!.additions.toLocaleString()} tone="green" offset={-2} />
              <Label text={"−" + pull()!.deletions.toLocaleString()} tone="red" offset={-2} />
            </View>
          </View>
        ) : (
          <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-start" }}>
            {page() === "Inbox" ? (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 7, paddingTop: 2 }}>
                <View
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: 3,
                    backgroundColor: thread()?.unread ? "#1683ed" : "transparent",
                  }}
                />
                <RepoSquare repo={p.item.repo} size={25} />
              </View>
            ) : (
              <Glyph
                name={page() === "Actions" ? runGlyph(p.item.status) : "Pull Requests"}
                paint={color(p.item.tone)}
                size={16}
              />
            )}
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Text style={{ ...font(), color: ink(), fontWeight: "600", flex: 1, numberOfLines: 1 }}>
                  {p.item.title}
                </Text>
                <Label text={age(p.item.time, clock())} dim offset={-2} />
              </View>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {page() !== "Actions" && <Chip text={p.item.status} tone={p.item.tone} />}
                <Text style={{ ...font(-1), color: muted(), flex: 1, numberOfLines: 1 }}>
                  {shortRepo(p.item.repo) +
                    (p.item.target.number ? " #" + p.item.target.number : "") +
                    (page() === "Pull Requests" && p.item.author ? " · " + p.item.author : "")}
                </Text>
              </View>
              {workflow() && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <RunStrip count={20} runs={strip()} height={12} open={(r) => select(runItem(r))} />
                  <Label text={pass() === null ? "—" : pass() + "%"} offset={-2} dim />
                </View>
              )}
            </View>
          </View>
        )}
      </View>
      {page() === "Now" && selectedRow() && expandedQueue() && (
        <View style={{ paddingLeft: 54, paddingRight: 12, paddingBottom: 10, gap: 8 }}>
          {p.item.target.kind === "pull" ? (
            <PullPage item={p.item} compact trailing={queueTools()} />
          ) : (
            <View
              style={{
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "space-between",
                flexWrap: "wrap",
              }}
            >
              <Btn
                title={p.item.target.kind === "run" ? "View workflow run" : "Open conversation"}
                plain
                click={() => openItem(p.item)}
              />
              {queueTools()}
            </View>
          )}
        </View>
      )}
    </View>
  );
}
function ListPane() {
  let list: ListRef | undefined;
  effect(() => {
    const i = selection(),
      n = rows().findIndex((r) => i && r.item?.id === i.id);
    if (n >= 0) list?.scrollToIndex({ index: n, animated: false, viewPosition: 0.5 });
  });
  return (
    <View
      focusable
      captureKeys={["j", "k", "down", "up", "a", "r", "e", "s", "m", "enter"]}
      onKeyDown={(e) => {
        const keys: Record<string, string> = {
          j: "next",
          k: "previous",
          ArrowDown: "next",
          ArrowUp: "previous",
          a: "approve",
          r: "rerun",
          e: "done",
          s: "snooze",
          m: "mute",
          Enter: "expand",
        };
        if (e.defaultPrevented && keys[e.key]) command(keys[e.key]);
      }}
      style={{ flex: 1, gap: 4, padding: 6 }}
    >
      {page() === "Now" && (
        <View
          style={{
            paddingHorizontal: 10,
            paddingTop: 9,
            paddingBottom: 6,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
            flexWrap: "wrap",
          }}
        >
          <Label text="Needs you" offset={3} bold />
          <Filters page="Now" />
        </View>
      )}
      {page() === "Inbox" && (
        <View style={{ paddingVertical: 5 }}>
          <Filters page="Inbox" />
        </View>
      )}
      {!rows().length ? (
        <Empty
          title={
            busy()
              ? "Loading…"
              : query()
                ? "No matches"
                : page() === "Now"
                  ? "You’re all caught up"
                  : page() === "Pull Requests" && filter()[page()] === "Waiting on you"
                    ? "No reviews waiting on you"
                    : "Nothing here"
          }
        />
      ) : (
        <List
          ref={(v) => {
            list = v;
          }}
          each={rows()}
          keyExtractor={(r) => (r.item ? r.key + "|" + r.item.revision : r.key)}
          estimatedItemSize={65}
          style={{ flex: 1 }}
          onViewableItemsChange={({ changed }) => {
            if (page() === "Actions")
              for (const t of changed) if (t.isViewable && t.item.item) void loadHistory(t.item.item);
          }}
        >
          {(r) =>
            r().kind === "item" ? (
              <ItemRow item={r().item!} />
            ) : r().kind === "group" ? (
              <View style={{ padding: 7 }}>
                <Label text={r().label + " · " + r().count} dim bold offset={-1} />
              </View>
            ) : (
              <Btn
                title={r().label}
                click={() => {
                  if (r().kind === "more") morePassing.set(!morePassing());
                  else {
                    const k = r().key.slice(5);
                    expandedBots.set(
                      expandedBots().includes(k)
                        ? expandedBots().filter((v) => v !== k)
                        : [...expandedBots(), k],
                    );
                  }
                }}
              />
            )
          }
        </List>
      )}
    </View>
  );
}
function Details(p: { item: Item }) {
  return (
    <View style={{ flex: 1 }}>
      {p.item.target.kind === "pull" ? (
        <PullPage item={p.item} />
      ) : p.item.target.kind === "thread" ? (
        <Conversation item={p.item} withHeader />
      ) : (
        <RunPage
          item={p.item}
          run={Object.values(history())
            .flat()
            .find((r) => String(r.id) === p.item.target.id)}
        />
      )}
    </View>
  );
}
function RepoPicker() {
  const term = signal(""),
    all = resource(
      () => "account",
      () => repositories(true),
    ),
    remote = resource(
      () => (term().trim().length >= 2 ? term().trim() : ""),
      async (q) => {
        await new Promise((r) => setTimeout(r, 350));
        if (q !== term().trim()) return [];
        return (await api<{ items: Repo[] }>("/search/repositories?per_page=20&q=" + encodeURIComponent(q)))
          .items;
      },
    );
  const names = computed(() =>
    Array.from(
      new Set([...(all.value() ?? data().repos), ...(remote.value() ?? [])].map((r) => r.full_name)),
    ).filter((n) => n.toLowerCase().includes(term().toLowerCase())),
  );
  return (
    <View style={{ flex: 1, gap: 7 }}>
      <Field label="Search repositories or owner/name" value={term()} change={term.set} autofocus />
      {!!(all.failure() || remote.failure()) && <Label text={all.failure() || remote.failure()} tone="red" />}
      <List each={names()} keyExtractor={(s) => s} estimatedItemSize={42} style={{ flex: 1 }}>
        {(n) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, padding: 5 }}>
            <Text style={{ ...font(), color: ink(), flex: 1 }}>{n()}</Text>
            <Btn title="Open" click={() => navigate(page(), n())} />
            <Btn title={prefs().pinnedRepos.includes(n()) ? "Unpin" : "Pin"} click={() => pin(n())} />
            <Btn
              title="Exclude…"
              click={() =>
                Menu.popup(
                  [
                    ["Repository", "excludedRepos", n()],
                    ["Owner", "excludedOwners", n().split("/")[0]],
                  ].map(([label, key, v]) => ({
                    label: "Exclude " + label.toLowerCase() + " " + v,
                    onSelect: () => {
                      const k = key as "excludedRepos" | "excludedOwners";
                      report(setPref(k, [...new Set([...prefs()[k], v])]));
                    },
                  })),
                )
              }
            />
          </View>
        )}
      </List>
    </View>
  );
}
const candidates = computed(() => [
  ...allQueue(),
  ...pulls().map(pullItem),
  ...notes().map(noteItem),
  ...allWorkflows().map((w) => runItem(w.primary)),
]);
function Sheet() {
  const q = signal(query()),
    label = () => sheet(),
    found = () =>
      candidates()
        .filter((i) => matches(i, q()))
        .slice(0, 60);
  function pause() {
    report(setPref("alertsPausedUntil", prefs().alertsPausedUntil > Date.now() ? 0 : Date.now() + 3600000));
  }
  return (
    <View style={{ flex: 1, padding: 18, gap: 10 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Heading text={label()} />
        <Btn title="Close" click={() => sheet.set("")} />
      </View>
      {label() === "Repositories" ? (
        <RepoPicker />
      ) : label() === "Search or jump to" ? (
        <View style={{ flex: 1, gap: 6 }}>
          <Field
            label="Search titles, repo:, author:, reason: or #number"
            value={q()}
            change={q.set}
            autofocus
            submit={() => {
              if (found()[0]) openItem(found()[0]);
            }}
          />
          <List each={found()} estimatedItemSize={44} style={{ flex: 1 }}>
            {(i) => <NavRow label={i().title + " · " + i().repo} click={() => openItem(i())} />}
          </List>
        </View>
      ) : label() === "Snooze" ? (
        <View style={{ gap: 6 }}>
          {["One hour", "Tomorrow", "Next week"].map((v, n) => (
            <Btn
              title={v}
              click={() => {
                const i = selection();
                if (i) snooze(i, Date.now() + [3600000, 86400000, 604800000][n]);
                sheet.set("");
              }}
            />
          ))}
        </View>
      ) : label() === "Mark all read" ? (
        <View style={{ gap: 8 }}>
          <Label text={"Mark " + items().length + " matching notifications as read?"} />
          <Btn
            title="Mark as read"
            primary
            click={() => {
              const snapshot = items().slice();
              enqueue(
                "Mark notifications read",
                snapshot.map((i) => () => markRead(i)),
              );
              sheet.set("");
            }}
          />
        </View>
      ) : label() === "Alerts" ? (
        <View style={{ gap: 8 }}>
          <Btn
            title={prefs().alertsPausedUntil > Date.now() ? "Resume alerts" : "Pause alerts for one hour"}
            click={pause}
          />
          <Btn title="Notification settings" click={() => desktop("settings", { tab: "General" })} />
        </View>
      ) : (
        <View style={{ gap: 8 }}>
          <Label text={data().login ? "Signed in as @" + data().login : "GitHub account"} />
          <Label
            text={
              lastSync() ? "Last updated " + new Date(lastSync()).toLocaleString() : "Waiting for first sync"
            }
          />
          {rate() && (
            <Label text={rate()!.remaining + " / " + rate()!.limit + " GitHub API requests remaining"} />
          )}
          {!!error() && <Label text={error()} tone="red" />}
          <Btn title="Refresh now" click={() => void refresh()} />
          <Btn title="Account settings" click={() => desktop("settings", { tab: "Account" })} />
        </View>
      )}
    </View>
  );
}
export function Workspace() {
  const sidebar = signal(true),
    sideWidth = signal(248);
  const detailWidth = () => windowSize().width - (sidebar() ? sideWidth() + 1 : 0);
  const compact = () => detailWidth() < 881;
  const toolbarWidth = () => detailWidth() - (sidebar() ? 0 : 100);
  const compactFilters = () =>
    toolbarWidth() < 810 + (scope() ? 148 : 0) + Math.max(0, font().fontSize - 13) * 24;
  effect(() => {
    if (page() !== "Now") return;
    const list = items(),
      current = selection();
    if (list.length && !list.some((i) => i.id === current?.id))
      untracked(() => {
        select(list[0], false);
        expandedQueue.set(true);
      });
  });

  const pendingTarget = signal("");
  effect(() => {
    const id = pendingTarget();
    if (!id) return;
    const item =
      candidates().find((i) => i.id === id || i.target.id === id) ??
      data()
        .runs.filter((r) => String(r.id) === id)
        .map(runItem)[0];
    if (item)
      untracked(() => {
        pendingTarget.set("");
        navigate(page(), "");
        openItem(item);
      });
  });
  onNavigate((m) => {
    if (m.action === "watch") {
      watch();
      return;
    }
    pendingTarget.set(m.item || "");
    if (m.page) navigate(m.page, "", m.filter);
  });
  listen((cmd) => {
    const i = selection();
    if (pages.includes(cmd as Page)) {
      navigate(cmd as Page);
      return;
    }
    switch (cmd) {
      case "refresh":
        void refresh();
        break;
      case "search":
        sheet.set("Search or jump to");
        break;
      case "undo":
        undo();
        break;
      case "inspector":
        inspector.set(!inspector());
        break;
      case "next":
        step(1);
        break;
      case "previous":
        step(-1);
        break;
      case "expand":
        if (i) {
          if (page() === "Now") expandedQueue.set(!expandedQueue());
          else openItem(i);
        }
        break;
      case "done":
        if (i && ["Now", "Inbox"].includes(page())) done(i);
        break;
      case "mute":
        if (i) mute(i);
        break;
      case "read":
        if (i?.target.kind === "thread") report(markRead(i));
        break;
      case "snooze":
        if (i) sheet.set("Snooze");
        break;
      case "browser":
        if (i) desktop("open", { url: i.url });
        break;
      case "copy":
        if (i) desktop("copy", { text: i.url });
        break;
    }
  });
  return (
    <View style={{ flex: 1 }}>
      <ResizablePanelGroup
        style={{ flex: 1 }}
        onResize={(e) => {
          if (sidebar() && e.sizes[0]) sideWidth.set(e.sizes[0]);
        }}
        handleStyle={{ backgroundColor: line() }}
      >
        <ResizablePanel size={sideWidth()} minSize={210} maxSize={320} fixed visible={sidebar()}>
          <Sidebar toggle={() => sidebar.set(false)} />
        </ResizablePanel>
        <ResizablePanel minSize={540}>
          <View style={{ flex: 1, backgroundColor: bg() }}>
            <View
              desktop={{ windowDrag: true }}
              style={{
                height: 52,
                paddingLeft: sidebar() ? 16 : 84,
                paddingRight: 12,
                flexDirection: "row",
                alignItems: "center",
                gap: 10,
                flexShrink: 0,
                borderBottomWidth: 1,
                borderColor: line(),
              }}
            >
              {!sidebar() && <Tool name="sidebar" label="Toggle sidebar" click={() => sidebar.set(true)} />}
              <Text style={{ ...font(3), color: ink(), fontWeight: "600", flexShrink: 1, numberOfLines: 1 }}>
                {page() === "Pull Requests" ? filter()[page()] : page()}
              </Text>
              {!!scope() && (
                <Button
                  accessibilityLabel={"Clear repository filter, " + scope()}
                  tooltip={<Label text={scope()} />}
                  onPress={() => navigate(page(), "")}
                  hoverStyle={{ backgroundColor: line() }}
                  focusVisibleStyle={{ borderColor: color("blue") }}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    flexShrink: 1,
                    gap: 4,
                    paddingHorizontal: 7,
                    height: 26,
                    borderRadius: 7,
                    borderWidth: 1,
                    borderColor: line(),
                    maxWidth: toolbarWidth() < 800 ? 96 : 148,
                  }}
                >
                  <Text style={{ ...font(-1), color: muted(), flexShrink: 1, numberOfLines: 1 }}>
                    {shortRepo(scope())}
                  </Text>
                  <Glyph name="close" size={11} paint={muted()} />
                </Button>
              )}
              {page() === "Actions" && <ActionFilters compact={compactFilters()} />}
              <View style={{ flex: 1 }} />
              {page() === "Now" && compact() && (
                <Tool name="inspector" label="Running and health" click={() => inspector.set(!inspector())} />
              )}
              {page() === "Inbox" && (
                <>
                  <Btn
                    title="Mark all read…"
                    disabled={!writable(true) || !items().length}
                    click={() => sheet.set("Mark all read")}
                  />
                  <Tool
                    name="group"
                    label={groupedByRepo() ? "Group by time" : "Group by repository"}
                    click={() => groupedByRepo.set(!groupedByRepo())}
                  />
                </>
              )}
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  width: toolbarWidth() > 980 ? 226 : toolbarWidth() > 780 ? 185 : 148,
                  height: 30,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: line(),
                  paddingHorizontal: 9,
                  gap: 4,
                  backgroundColor: dark() ? "#28282d" : "#f4f4f6",
                }}
              >
                <Glyph name="search" size={15} paint={muted()} />
                <View style={{ flex: 1 }}>
                  <Field
                    bare
                    label="Search or jump to…"
                    placeholder={toolbarWidth() > 980 ? "Search or jump to…" : "Search…"}
                    value={query()}
                    change={query.set}
                    submit={() => sheet.set("Search or jump to")}
                  />
                </View>
                <View
                  role="button"
                  accessibilityLabel="Jump…"
                  onPress={() => sheet.set("Search or jump to")}
                  style={{ backgroundColor: line(), borderRadius: 5, paddingHorizontal: 4 }}
                >
                  <Label text="⌘K" dim offset={-3} />
                </View>
              </View>
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 1,
                  paddingLeft: 8,
                  borderLeftWidth: 1,
                  borderColor: line(),
                }}
              >
                <Tool
                  name="refresh"
                  label="Refresh"
                  disabled={busy() || !account().signedIn}
                  click={() => void refresh()}
                />
                <Tool name="repositories" label="Repositories" click={() => sheet.set("Repositories")} />
                <Tool
                  name={prefs().alertsPausedUntil > clock() ? "bellOff" : "bell"}
                  label="Alerts"
                  click={() => sheet.set("Alerts")}
                />
              </View>
              <View
                role="button"
                accessibilityLabel="Settings…"
                onPress={() => desktop("settings")}
                style={{
                  width: 27,
                  height: 27,
                  borderRadius: 14,
                  backgroundColor: "#384c72",
                  justifyContent: "center",
                  alignItems: "center",
                }}
              >
                <Text style={{ fontSize: 13, color: "#fff", fontWeight: "600" }}>
                  {(data().login[0] || "•").toUpperCase()}
                </Text>
              </View>
            </View>
            {!!error() && !sheet() && (
              <View style={{ padding: 6 }}>
                <Label text={error()} tone="red" lines={2} />
              </View>
            )}
            {!initialized() ? (
              <Empty title="Opening RepoRadar…" />
            ) : !account().signedIn ? (
              <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 10 }}>
                <Heading text="Sign in to GitHub" />
                <Label text="Connect your account to see reviews, notifications and workflow runs." dim />
                <Btn title="Account settings" primary click={() => desktop("settings", { tab: "Account" })} />
              </View>
            ) : (
              <View style={{ flex: 1 }}>
                {page() === "Now" && <Metrics />}
                {page() === "Now" ? (
                  <ResizablePanelGroup style={{ flex: 1 }} handleStyle={{ backgroundColor: line() }}>
                    <ResizablePanel minSize={compact() ? 320 : 530}>
                      <ListPane />
                      <Footer />
                    </ResizablePanel>
                    <ResizablePanel
                      size={compact() ? 320 : 420}
                      minSize={320}
                      maxSize={520}
                      visible={!compact()}
                    >
                      {!compact() && <Inspector />}
                    </ResizablePanel>
                  </ResizablePanelGroup>
                ) : (
                  <ResizablePanelGroup style={{ flex: 1 }} handleStyle={{ backgroundColor: line() }}>
                    <ResizablePanel
                      size={page() === "Pull Requests" ? 320 : page() === "Actions" ? 360 : 430}
                      minSize={280}
                      maxSize={560}
                    >
                      <ListPane />
                      <Footer />
                    </ResizablePanel>
                    <ResizablePanel minSize={310}>
                      {selection() ? (
                        <Details item={selection()!} />
                      ) : (
                        <Empty
                          icon={<Glyph name={page() as GlyphName} size={38} paint={muted()} />}
                          title={
                            page() === "Pull Requests"
                              ? "No Pull Request Selected"
                              : page() === "Inbox"
                                ? "No Conversation Selected"
                                : "No Workflow Selected"
                          }
                          note={
                            page() === "Pull Requests"
                              ? "Pick one to see whether it can merge and who it’s waiting on."
                              : page() === "Inbox"
                                ? "Pick a notification to read it here."
                                : "Pick a workflow to see its run, graph and logs."
                          }
                        />
                      )}
                    </ResizablePanel>
                  </ResizablePanelGroup>
                )}
              </View>
            )}
            {page() === "Now" && compact() && inspector() && (
              <Overlay
                style={{
                  position: "fixed",
                  top: 52,
                  bottom: 10,
                  right: 10,
                  width: 390,
                  backgroundColor: bg(),
                  borderWidth: 1,
                  borderColor: line(),
                  borderRadius: 14,
                }}
                onCancel={() => inspector.set(false)}
                onPressOutside={() => inspector.set(false)}
              >
                <Inspector />
              </Overlay>
            )}
            {!!sheet() && (
              <Overlay
                onPressOutside={() => sheet.set("")}
                onCancel={() => sheet.set("")}
                style={{
                  position: "fixed",
                  right: 12,
                  top: 52,
                  width: sheet() === "Repositories" || sheet() === "Search or jump to" ? 440 : 325,
                  height:
                    sheet() === "Repositories"
                      ? 430
                      : sheet() === "Search or jump to"
                        ? 360
                        : sheet() === "Sync status"
                          ? 230
                          : 170,
                  backgroundColor: surface(),
                  borderRadius: 16,
                  borderWidth: 1,
                  borderColor: line(),
                  boxShadow: "0 8px 30px rgba(0,0,0,0.3)",
                }}
              >
                <Sheet />
              </Overlay>
            )}
            {operations().map((o) => (
              <View
                style={{
                  padding: 7,
                  flexDirection: "row",
                  gap: 6,
                  alignItems: "center",
                  backgroundColor: surface(),
                }}
              >
                <Label
                  text={o.failed ?? o.title + (o.sending ? "…" : "")}
                  tone={o.failed ? "red" : "neutral"}
                />
                {!o.sending && <Btn title={o.failed ? "Dismiss" : "Undo"} click={() => undo(o)} />}
                {!!o.failed && <Btn title="Retry" click={() => void commit(o)} />}
              </View>
            ))}
          </View>
        </ResizablePanel>
      </ResizablePanelGroup>
    </View>
  );
}
