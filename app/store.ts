import { batch, computed, cleanup, effect, signal, untracked } from "nsh";
import {
  active,
  blank,
  bots,
  excluded,
  failed,
  matches,
  noteItem,
  pages,
  pullItem,
  queue,
  runItem,
  stateOf,
  workflows,
  type DataSet,
  type Item,
  type Page,
  type Run,
} from "./domain";
import {
  account,
  api,
  blockedUntil,
  desktop,
  error,
  fetchNotes,
  fetchPulls,
  fetchRuns,
  fetchWorkflows,
  initialized,
  message,
  pollSeconds,
  prefs,
  rate,
  report,
  repositories,
  scopes,
  setPref,
  writable,
} from "./services";

export const data = signal<DataSet>(blank()),
  busy = signal(false),
  lastSync = signal(0),
  clock = signal(Date.now());
export const page = signal<Page>(pages.find((p) => p === prefs().nshNavigation.page) ?? "Now"),
  scope = signal(prefs().nshNavigation.scope || "");
export const query = signal(""),
  filter = signal<Record<Page, string>>({
    Now: "All",
    Inbox: "Unread",
    "Pull Requests": "Waiting on you",
    Actions: "All",
  });
export const filters: Record<Page, string[]> = {
  Now: ["All", "Reviews", "CI & deploys", "Mentions"],
  Inbox: ["Unread", "Participating", "Mentions", "CI", "All"],
  "Pull Requests": ["Waiting on you", "Yours", "Mentioned"],
  Actions: ["All", "Failing", "Running", "Waiting"],
};
export const selection = signal<Item | null>(null),
  detailVersion = signal(0),
  inspector = signal(false),
  sheet = signal("");
export const morePassing = signal(false),
  groupedByRepo = signal(false),
  expandedBots = signal<string[]>([]);
export const history = signal<Record<string, Run[]>>({}),
  watched = signal<number[]>([]);
const historyRequests = new Map<string, number>();
export const allWorkflows = computed(() =>
  workflows(data()).filter((w) => !excluded(w.latest.repository.full_name, prefs())),
);
export const allQueue = computed(() => queue(data(), prefs(), clock()));
export const notes = computed(() =>
  data().notes.filter(
    (n) => !excluded(n.repository.full_name, prefs()) && !(prefs().snoozedThreads[n.id] > clock()),
  ),
);
export const pulls = computed(() =>
  data().pulls.filter((p) => !excluded(p.repository.nameWithOwner, prefs())),
);
export const running = computed(() =>
  allWorkflows()
    .map((w) => w.latest)
    .filter(active),
);
const pendingIDs = signal<string[]>([]);
function itemsFor(p: Page, f: string): Item[] {
  if (p === "Now")
    return allQueue().filter(
      (i) =>
        f === "All" ||
        (f === "Reviews" ? i.status === "Review requested" : f === "Mentions" ? i.tier === 5 : i.tier < 3),
    );
  if (p === "Inbox")
    return notes()
      .filter(
        (n) =>
          f === "All" ||
          (f === "Unread"
            ? n.unread
            : f === "Mentions"
              ? n.reason.includes("mention")
              : f === "CI"
                ? n.subject.type === "CheckSuite"
                : !["subscribed", "manual", "ci_activity", "security_alert"].includes(n.reason)),
      )
      .map((n) => ({
        ...noteItem(n),
        author: data().pulls.find(
          (p) =>
            p.repository.nameWithOwner === n.repository.full_name && p.number === noteItem(n).target.number,
        )?.author?.login,
      }))
      .sort((a, b) => b.time.localeCompare(a.time));
  if (p === "Pull Requests")
    return pulls()
      .filter((v) =>
        f === "Yours"
          ? v.roles.includes("yours")
          : f === "Mentioned"
            ? !v.roles.includes("yours") && v.roles.some((r) => r === "assigned" || r === "mentioned")
            : v.roles.includes("waiting") && !v.isDraft,
      )
      .sort((a, b) =>
        f === "Waiting on you"
          ? Number(!!b.direct) - Number(!!a.direct) || a.createdAt.localeCompare(b.createdAt)
          : b.updatedAt.localeCompare(a.updatedAt),
      )
      .map(pullItem);
  return allWorkflows()
    .filter(
      (w) =>
        f === "All" ||
        (f === "Failing"
          ? w.base && failed(stateOf(w.base))
          : f === "Running"
            ? w.latest.status === "in_progress"
            : w.waiting || w.latest.status === "queued"),
    )
    .map((w) => runItem(w.primary));
}
export function filteredCount(p: Page, value: string, repo = scope()) {
  return itemsFor(p, value).filter((i) => !repo || i.repo === repo).length;
}
export const items = computed(() =>
  itemsFor(page(), filter()[page()]).filter(
    (i) => (!scope() || i.repo === scope()) && !pendingIDs().includes(i.revision) && matches(i, query()),
  ),
);
export interface ListRow {
  key: string;
  label: string;
  kind: "group" | "item" | "bots" | "more";
  item?: Item;
  count?: number;
  children?: Item[];
}
export const rows = computed<ListRow[]>(() => {
  const list = items();
  if (page() !== "Inbox" && page() !== "Actions")
    return list.map((item) => ({ key: item.id, label: item.title, kind: "item", item }));
  const grouped = new Map<string, Item[]>(),
    midnight = new Date(clock());
  midnight.setHours(0, 0, 0, 0);
  const week = new Date(midnight);
  week.setDate(week.getDate() - week.getDay());
  for (const i of list) {
    const key =
      page() === "Actions"
        ? (allWorkflows().find((w) => w.primary.id === Number(i.target.id))?.group ?? "Passing")
        : groupedByRepo()
          ? i.repo
          : Date.parse(i.time) >= midnight.getTime()
            ? "Today"
            : Date.parse(i.time) >= week.getTime()
              ? "Earlier this week"
              : "Older";
    const group = grouped.get(key);
    if (group) group.push(i);
    else grouped.set(key, [i]);
  }
  const out: ListRow[] = [];
  for (const key of page() === "Actions"
    ? ["Needs attention", "Running", "Passing"]
    : Array.from(grouped.keys())) {
    const group = grouped.get(key);
    if (!group?.length) continue;
    out.push({ key: "group/" + key, label: key, kind: "group", count: group.length });
    const botItems =
      page() === "Inbox"
        ? group.filter(
            (i) =>
              bots.includes(i.author || "") ||
              /^(Bump |Update dependency |(build|chore|fix)\(deps)/i.test(i.title),
          )
        : [];
    const visible = key === "Passing" && !morePassing() ? group.slice(0, 10) : group;
    for (const item of visible) {
      if (botItems.length > 1 && botItems.includes(item)) {
        if (item === botItems[0])
          out.push({
            kind: "bots",
            key: "bots/" + key,
            label: "Bots · " + botItems.length + " updates",
            children: botItems,
          });
        if (!expandedBots().includes(key)) continue;
      }
      out.push({ kind: "item", key: item.id, label: item.title, item });
    }
    if (key === "Passing" && group.length > 10)
      out.push({
        kind: "more",
        key: "more",
        label: morePassing() ? "Show fewer" : "Show " + (group.length - 10) + " more",
      });
  }
  return out;
});
export function pageCount(p: Page, repo = "") {
  const inRepo = (r: string) => !repo || r === repo;
  if (p === "Now") return allQueue().filter((i) => inRepo(i.repo)).length;
  if (p === "Inbox") return notes().filter((n) => n.unread && inRepo(n.repository.full_name)).length;
  if (p === "Actions")
    return allWorkflows().filter((w) => inRepo(w.latest.repository.full_name) && failed(stateOf(w.latest)))
      .length;
  return pulls().filter(
    (v) =>
      inRepo(v.repository.nameWithOwner) &&
      (v.roles.includes("yours") || (v.roles.includes("waiting") && !v.isDraft)),
  ).length;
}
let selectionTimer: ReturnType<typeof setTimeout> | undefined;
const savedSelection = new Map<string, Item>();
const listKey = () => scope() + "|" + page() + "|" + filter()[page()];
export function select(item: Item | null, autoRead = true) {
  clearTimeout(selectionTimer);
  selection.set(item);
  if (!item) return;
  savedSelection.set(listKey(), item);
  const session = account().session;
  if (autoRead && prefs().autoReadSeconds > 0)
    selectionTimer = setTimeout(() => {
      if (account().session !== session || selection()?.revision !== item.revision) return;
      if (
        item.target.kind === "thread" &&
        data().notes.find((n) => n.id === item.target.id)?.unread &&
        writable(true)
      )
        report(markRead(item));
      else if (!prefs().seenItems.includes(item.revision))
        report(setPref("seenItems", [...prefs().seenItems, item.revision]));
    }, prefs().autoReadSeconds * 1000);
}
export function navigate(p: Page, repo = scope(), f?: string) {
  batch(() => {
    scope.set(repo);
    page.set(p);
    if (f) filter.set({ ...filter(), [p]: f });
    query.set("");
    sheet.set("");
    select(savedSelection.get(listKey()) ?? null, false);
  });
  report(setPref("nshNavigation", { page: p, scope: repo }));
}
export function openItem(i: Item) {
  if (i.target.kind === "run") {
    navigate("Actions", scope(), "All");
    morePassing.set(true);
  } else if (i.target.kind === "thread") navigate("Inbox", scope(), "All");
  else {
    const p = data().pulls.find((p) => p.id === i.target.id);
    navigate(
      "Pull Requests",
      scope(),
      p?.roles.includes("yours") ? "Yours" : p?.roles.includes("waiting") ? "Waiting on you" : "Mentioned",
    );
  }
  select(i);
}
export function step(delta: number) {
  const list = rows().flatMap((r) => (r.item ? [r.item] : []));
  if (!list.length) return;
  const at = list.findIndex((i) => i.id === selection()?.id);
  select(list[Math.min(list.length - 1, Math.max(0, at + delta))]);
}
export async function loadHistory(i: Item) {
  const w = allWorkflows().find((w) => String(w.primary.id) === i.target.id);
  if (!w || historyRequests.get(w.key) === w.latest.id) return;
  const session = account().session,
    rev = w.latest.id;
  historyRequests.set(w.key, rev);
  const branch = data().repos.find((r) => r.full_name === i.repo)?.default_branch;
  try {
    const list = await api<{ workflow_runs: Run[] }>(
      "/repos/" +
        i.repo +
        "/actions/workflows/" +
        w.latest.workflow_id +
        "/runs?per_page=20" +
        (branch ? "&branch=" + encodeURIComponent(branch) : ""),
    );
    if (session === account().session && historyRequests.get(w.key) === rev)
      history.set({ ...history(), [w.key]: list.workflow_runs.slice().reverse() });
  } catch {
    if (historyRequests.get(w.key) === rev) historyRequests.delete(w.key);
  }
}
let serial = 0,
  lastRepos = 0,
  lastNotes = 0,
  lastPulls = 0,
  lastRuns = 0;
let refreshQueued = false;
let known: Set<string> | null = null;
export const traySnapshot = computed(() => ({
  count: pageCount("Now"),
  failing: pageCount("Actions"),
  unread: pageCount("Inbox"),
  reviews: filteredCount("Pull Requests", "Waiting on you", ""),
  running: running().length,
  watching: watched().length > 0,
  items: allQueue().slice(0, 5),
  runs: running().slice(0, 4).map(runItem),
  login: data().login,
}));
export function publishTray() {
  desktop("tray", traySnapshot());
}
function notifyChanges() {
  const items = allQueue(),
    revisions = new Set(items.map((i) => i.revision));
  if (known && Date.now() > prefs().alertsPausedUntil)
    for (const i of items) {
      const type =
        i.tier === 1
          ? "notifyPushFailed"
          : i.tier === 2
            ? "notifyDeployments"
            : i.status === "Review requested"
              ? "notifyReviews"
              : i.tier === 5
                ? "notifyMentions"
                : null;
      if (type && prefs()[type] && !known.has(i.revision))
        desktop("notify", {
          id: i.id,
          revision: i.revision,
          title: i.title,
          body: i.repo + " · " + i.status,
          category: i.tier === 1 ? "PUSH_FAILED" : i.tier === 2 ? "DEPLOYMENT" : "OPEN",
        });
    }
  known = revisions;
  const ended = data().runs.filter((r) => watched().includes(r.id) && !active(r));
  for (const r of ended)
    desktop("notify", {
      id: String(r.id),
      revision: "finished/" + r.id,
      title: r.name + " finished",
      body: r.repository.full_name + " · " + stateOf(r),
    });
  if (ended.length) watched.set(watched().filter((id) => !ended.some((r) => r.id === id)));
  publishTray();
}
export async function refresh(force = true) {
  if (!account().signedIn || Date.now() < blockedUntil()) return;
  if (busy()) {
    if (force) refreshQueued = true;
    return;
  }
  const token = ++serial,
    now = Date.now(),
    low = (rate()?.remaining ?? 1000) < (rate()?.limit ?? 1000) * 0.05 ? 120000 : 0;
  const full = force || now - lastRepos >= Math.max(low, 60000 * prefs().refreshMinutes);
  const inbox = force || now - lastNotes >= Math.max(low, pollSeconds() * 1000);
  const prs = force || now - lastPulls >= Math.max(low, 60000);
  const runs = full || now - lastRuns >= Math.max(low, running().length ? 15000 : 60000);
  if (!full && !inbox && !prs && !runs) return;
  busy.set(true);
  try {
    const base = data(),
      login = base.login || (await api<{ login: string }>("/user")).login;
    if (token !== serial) return;
    const changes: Partial<DataSet> = { login };
    const tasks: Promise<void>[] = [];
    if (inbox)
      tasks.push(
        fetchNotes().then((v) => {
          changes.notes = v;
          if (token === serial) lastNotes = now;
        }),
      );
    if (prs)
      tasks.push(
        fetchPulls().then((v) => {
          changes.pulls = v;
          if (token === serial) lastPulls = now;
        }),
      );
    if (full)
      tasks.push(
        repositories().then(async (repos) => {
          changes.repos = repos;
          Object.assign(changes, await fetchWorkflows(repos, base.runs, base.disabled));
          if (token === serial) lastRepos = lastRuns = now;
        }),
      );
    else if (runs)
      tasks.push(
        (async () => {
          const recent = new Set(
            base.runs
              .filter((r) => active(r) || now - Date.parse(r.updated_at) < 86400000)
              .map((r) => r.repository.full_name),
          );
          const groups = await Promise.all(
            Array.from(recent).map(
              async (repo) =>
                await fetchRuns(repo).catch(() => base.runs.filter((r) => r.repository.full_name === repo)),
            ),
          );
          changes.runs = base.runs.filter((r) => !recent.has(r.repository.full_name)).concat(...groups);
          if (token === serial) lastRuns = now;
        })(),
      );
    const results = await Promise.allSettled(tasks);
    if (token !== serial) return;
    data.set({ ...data(), ...changes });
    lastSync.set(now);
    const fail = results.find((r) => r.status === "rejected");
    error.set(fail?.status === "rejected" ? message(fail.reason) : "");
    notifyChanges();
  } catch (e) {
    if (token === serial) error.set(message(e));
  } finally {
    if (token === serial) {
      busy.set(false);
      if (refreshQueued) {
        refreshQueued = false;
        void refresh();
      }
    }
  }
}
export async function markRead(i: Item) {
  if (!writable(true)) return;
  await api("/notifications/threads/" + i.target.id, "PATCH");
  data.set({
    ...data(),
    notes: data().notes.map((n) => (n.id === i.target.id ? { ...n, unread: false } : n)),
  });
  publishTray();
}
type Task = () => Promise<unknown>;
interface Operation {
  id: number;
  title: string;
  item?: Item;
  session: number;
  tasks: Task[];
  after?: () => void;
  timer?: ReturnType<typeof setTimeout>;
  failed?: string;
  sending?: boolean;
}
export const operations = signal<Operation[]>([]);
let nextOp = 0;
function remove(op: Operation) {
  operations.set(operations().filter((v) => v.id !== op.id));
  if (op.item) pendingIDs.set(pendingIDs().filter((id) => id !== op.item!.revision));
}
export function undo(
  op = operations()
    .filter((v) => !v.sending)
    .slice(-1)[0],
) {
  if (!op || op.sending) return;
  clearTimeout(op.timer);
  remove(op);
}
export async function commit(op: Operation) {
  if (op.sending || !operations().includes(op)) return;
  op.sending = true;
  op.failed = undefined;
  operations.set([...operations()]);
  try {
    while (op.tasks.length) {
      if (op.session !== account().session) return;
      await op.tasks[0]();
      op.tasks.shift();
    }
    if (op.session !== account().session) return;
    op.after?.();
    remove(op);
    detailVersion.set(detailVersion() + 1);
    await refresh();
  } catch (e) {
    op.failed = message(e);
    op.sending = false;
    if (op.item) pendingIDs.set(pendingIDs().filter((id) => id !== op.item!.revision));
    operations.set([...operations()]);
  }
}
export function enqueue(title: string, tasks: Task[], item?: Item, after?: () => void) {
  if (item && operations().some((o) => o.item?.revision === item.revision)) return;
  const op: Operation = { id: ++nextOp, title, item, session: account().session, tasks, after };
  if (item) pendingIDs.set([...pendingIDs(), item.revision]);
  operations.set([...operations(), op]);
  op.timer = setTimeout(() => {
    void commit(op);
  }, 4000);
}
export function done(i: Item) {
  if (i.noteIDs.length && !writable(true)) return;
  enqueue(
    "Marked done",
    i.noteIDs.map((id) => () => api("/notifications/threads/" + id, "DELETE")),
    i,
    () => {
      report(setPref("doneItems", [...prefs().doneItems, i.revision]));
      data.set({ ...data(), notes: data().notes.filter((n) => !i.noteIDs.includes(n.id)) });
      if (selection()?.id === i.id) select(null);
    },
  );
}
export function snooze(i: Item, until: number) {
  const key = i.target.kind === "thread" ? "snoozedThreads" : "snoozedItems";
  enqueue(
    "Snoozed",
    [() => setPref(key, { ...prefs()[key], [key === "snoozedThreads" ? i.target.id : i.id]: until })],
    i,
    () => select(null),
  );
}
export function mute(i: Item) {
  if (i.target.kind !== "thread" || !writable(true)) return;
  enqueue(
    "Muted thread",
    [
      () => api("/notifications/threads/" + i.target.id + "/subscription", "PUT", { ignored: true }),
      () => api("/notifications/threads/" + i.target.id, "DELETE"),
    ],
    i,
    () => select(null),
  );
}
export function watch() {
  watched.set(watched().length ? [] : running().map((r) => r.id));
  publishTray();
}
export function start() {
  const tick = setInterval(() => {
    clock.set(Date.now());
    void refresh(false);
  }, 15000);
  cleanup(() => clearInterval(tick));
  let initial = true;
  effect(() => {
    if (!initialized()) return;
    account();
    untracked(() => {
      serial++;
      refreshQueued = false;
      blockedUntil.set(0);
      scopes.set(null);
      rate.set(null);
      pollSeconds.set(60);
      lastNotes = lastPulls = lastRuns = lastRepos = 0;
      busy.set(false);
      for (const o of operations()) clearTimeout(o.timer);
      operations.set([]);
      pendingIDs.set([]);
      data.set(blank());
      savedSelection.clear();
      select(null);
      historyRequests.clear();
      history.set({});
      watched.set([]);
      known = null;
      lastSync.set(0);
      publishTray();
      if (initial) {
        initial = false;
        page.set(pages.find((p) => p === prefs().nshNavigation.page) ?? "Now");
        scope.set(prefs().nshNavigation.scope || "");
      } else {
        error.set("");
        scope.set("");
      }
      void refresh();
    });
  });
}
