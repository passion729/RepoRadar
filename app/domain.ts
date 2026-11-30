export type Page = "Now" | "Inbox" | "Pull Requests" | "Actions";
export const pages: Page[] = ["Now", "Inbox", "Pull Requests", "Actions"];
export type Tone = "blue" | "red" | "green" | "amber" | "purple" | "neutral";
export interface Repo {
  full_name: string;
  default_branch: string;
  pushed_at: string;
  archived: boolean;
}
export interface User {
  login: string;
}
export interface Run {
  id: number;
  workflow_id: number;
  name: string;
  display_title: string;
  run_number: number;
  html_url: string;
  head_branch: string;
  head_sha: string;
  path?: string;
  status: string;
  conclusion: string | null;
  created_at: string;
  updated_at: string;
  run_started_at?: string;
  actor?: User;
  repository: Repo;
}
export interface Job {
  id: number;
  name: string;
  status: string;
  conclusion?: string;
  html_url: string;
  started_at: string;
  completed_at?: string;
  steps?: {
    name: string;
    number: number;
    status: string;
    conclusion?: string;
    started_at?: string;
    completed_at?: string;
  }[];
}
export interface Pull {
  id: string;
  databaseId: number;
  number: number;
  title: string;
  url: string;
  author?: User;
  repository: { nameWithOwner: string };
  createdAt: string;
  updatedAt: string;
  isDraft: boolean;
  mergeStateStatus: string;
  mergeable: string;
  reviewDecision?: string;
  additions: number;
  deletions: number;
  commits?: { nodes: { commit: { statusCheckRollup?: { state: string } | null } }[] };
  roles: string[];
  direct?: boolean;
}
export interface Note {
  id: string;
  unread: boolean;
  reason: string;
  updated_at: string;
  repository: Repo;
  subject: { title: string; url: string | null; type: string; latest_comment_url?: string };
}
export interface Deployment {
  environment: { id: number; name: string };
  current_user_can_approve: boolean;
}
export interface DataSet {
  login: string;
  repos: Repo[];
  pulls: Pull[];
  notes: Note[];
  runs: Run[];
  disabled: string[];
  deployments: Record<string, Deployment[]>;
}
export const blank = (): DataSet => ({
  login: "",
  repos: [],
  pulls: [],
  notes: [],
  runs: [],
  disabled: [],
  deployments: {},
});
export interface Preferences {
  refreshMinutes: number;
  lookbackDays: number;
  autoReadSeconds: number;
  doneAfterReply: boolean;
  showMenuBarIcon: boolean;
  notifyPushFailed: boolean;
  notifyReviews: boolean;
  notifyMentions: boolean;
  notifyDeployments: boolean;
  fontSize: number;
  fontFamily: string;
  monoFontFamily: string;
  pinnedRepos: string[];
  excludedRepos: string[];
  excludedOwners: string[];
  doneItems: string[];
  seenItems: string[];
  snoozedItems: Record<string, number>;
  snoozedThreads: Record<string, number>;
  replyDrafts: Record<string, string>;
  alertsPausedUntil: number;
  nshNavigation: Record<string, string>;
}
export const defaults: Preferences = {
  refreshMinutes: 5,
  lookbackDays: 30,
  autoReadSeconds: 3,
  doneAfterReply: true,
  showMenuBarIcon: true,
  notifyPushFailed: true,
  notifyReviews: true,
  notifyMentions: true,
  notifyDeployments: true,
  fontSize: 13,
  fontFamily: "",
  monoFontFamily: "",
  pinnedRepos: [],
  excludedRepos: [],
  excludedOwners: [],
  doneItems: [],
  seenItems: [],
  snoozedItems: {},
  snoozedThreads: {},
  replyDrafts: {},
  alertsPausedUntil: 0,
  nshNavigation: {},
};
export function excluded(repo: string, p: Preferences) {
  return (
    p.excludedRepos.some((v) => v.toLowerCase() === repo.toLowerCase()) ||
    p.excludedOwners.some((v) => v.toLowerCase() === repo.split("/")[0].toLowerCase())
  );
}
export function numberOf(n: Note) {
  const match = n.subject.url?.match(/\/(?:issues|pulls)\/(\d+)$/);
  return match ? Number(match[1]) : 0;
}
export function noteURL(n: Note) {
  const root = "https://github.com/" + n.repository.full_name;
  const num = numberOf(n);
  return num
    ? root + (n.subject.type === "PullRequest" ? "/pull/" : "/issues/") + num
    : root +
        ({ CheckSuite: "/actions", Release: "/releases", Discussion: "/discussions" }[n.subject.type] ?? "");
}
export function stateOf(r: { status: string; conclusion?: string | null }) {
  return (r.conclusion || r.status || "unknown").toLowerCase();
}
export const active = (run: Run) => run.status !== "completed";
export const failed = (s: string) =>
  ["failure", "failed", "timed_out", "action_required", "error", "startup_failure"].includes(s.toLowerCase());
export function tone(s: string): Tone {
  if (failed(s) || /conflict|changes.requested/i.test(s)) return "red";
  if (/^(success|passed|approved|clean|ready)$/i.test(s)) return "green";
  if (/waiting|pending|queued|blocked/i.test(s)) return "amber";
  if (/progress|running|review/i.test(s)) return "blue";
  return "neutral";
}
export function pretty(s?: string | null) {
  return (s || "Unknown")
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^./, (c) => c.toUpperCase());
}
export function age(s: string, now = Date.now()) {
  const m = Math.max(0, Math.floor((now - Date.parse(s)) / 60000));
  return m < 1 ? "now" : m < 60 ? m + "m" : m < 1440 ? Math.floor(m / 60) + "h" : Math.floor(m / 1440) + "d";
}
export const runKey = (r: Run) => r.repository.full_name + ":" + r.workflow_id;
export function remainingTime(run: Run, recent: Run[], now: number) {
  const durations = recent
    .filter((other) => runKey(other) === runKey(run) && other.conclusion === "success")
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, 10)
    .map((other) => Date.parse(other.updated_at) - Date.parse(other.run_started_at || other.created_at))
    .filter((ms) => ms > 0)
    .sort((a, b) => a - b);
  if (!durations.length) return "";
  const middle = Math.floor(durations.length / 2);
  const typical = (durations[middle] + durations[Math.floor((durations.length - 1) / 2)]) / 2;
  const left = typical - (now - Date.parse(run.run_started_at || run.created_at));
  const minutes = Math.max(1, Math.round(Math.abs(left) / 60000));
  return left >= 0 ? "about " + minutes + " min left" : minutes + " min slower than usual";
}
export function passRate(runs: Run[]) {
  const counted = runs.filter((r) => r.conclusion === "success" || failed(stateOf(r)));
  return counted.length
    ? Math.round((100 * counted.filter((r) => r.conclusion === "success").length) / counted.length)
    : null;
}
export const pullKey = (p: Pull) => p.repository.nameWithOwner + "#" + p.number;
const seconds = (date: string) => (Date.parse(date) / 1000).toFixed(1);
export const seenRun = (r: Run) => "run-" + r.id + "-" + seconds(r.updated_at);
export const seenPull = (p: Pull) => "pr-" + p.databaseId + "-" + seconds(p.updatedAt);
export const checks = (p: Pull) => p.commits?.nodes[0]?.commit.statusCheckRollup?.state ?? "";
export const ready = (p: Pull) => ["CLEAN", "HAS_HOOKS"].includes(p.mergeStateStatus);
export const bots = ["dependabot[bot]", "renovate[bot]", "github-actions[bot]"];
export interface Workflow {
  key: string;
  latest: Run;
  base?: Run;
  waiting?: Run;
  primary: Run;
  group: string;
}
export function workflows(data: DataSet): Workflow[] {
  const groups = new Map<string, Run[]>(),
    branches = new Map(data.repos.map((r) => [r.full_name, r.default_branch]));
  for (const r of data.runs) {
    const k = runKey(r);
    if (data.disabled.includes(k)) continue;
    const group = groups.get(k);
    if (group) group.push(r);
    else groups.set(k, [r]);
  }
  return Array.from(groups.entries())
    .map(([key, runs]) => {
      runs.sort((a, b) => b.created_at.localeCompare(a.created_at));
      const latest = runs[0],
        branch = branches.get(latest.repository.full_name);
      const base = runs.find((r) => !branch || branch === r.head_branch),
        waiting = runs.find((r) => r.status === "waiting");
      const needs = !!waiting || (!!base && failed(stateOf(base)));
      return {
        key,
        latest,
        base,
        waiting,
        primary: needs ? (waiting ?? base!) : latest,
        group: needs ? "Needs attention" : active(latest) ? "Running" : "Passing",
      };
    })
    .sort((a, b) => b.latest.created_at.localeCompare(a.latest.created_at));
}
export type Target = {
  kind: "pull" | "thread" | "run";
  repo: string;
  id: string;
  number?: number;
  job?: number;
};
export interface Item {
  id: string;
  title: string;
  repo: string;
  status: string;
  tone: Tone;
  url: string;
  target: Target;
  time: string;
  author?: string;
  reason?: string;
  revision: string;
  tier: number;
  direct?: boolean;
  noteIDs: string[];
}
export function pullItem(p: Pull): Item {
  const repo = p.repository.nameWithOwner,
    status = ready(p) ? "Ready" : pretty(p.reviewDecision || p.mergeStateStatus);
  return {
    id: pullKey(p),
    repo,
    title: p.title,
    status,
    tone: tone(status),
    url: p.url,
    target: { kind: "pull", repo, id: p.id, number: p.number },
    time: p.updatedAt,
    author: p.author?.login,
    revision: seenPull(p),
    tier: 0,
    noteIDs: [],
  };
}
export function runItem(r: Run): Item {
  const repo = r.repository.full_name,
    status = pretty(stateOf(r));
  return {
    id: String(r.id),
    repo,
    title: r.name || r.display_title,
    status,
    tone: tone(status),
    url: r.html_url,
    target: { kind: "run", repo, id: String(r.id) },
    time: r.updated_at,
    author: r.actor?.login,
    revision: seenRun(r),
    tier: 0,
    noteIDs: [],
  };
}
export function noteItem(n: Note): Item {
  const repo = n.repository.full_name;
  return {
    id: n.id,
    repo,
    title: n.subject.title,
    status: pretty(n.reason),
    tone: n.reason.includes("mention") ? "purple" : "neutral",
    url: noteURL(n),
    target: { kind: "thread", repo, id: n.id, number: numberOf(n) },
    time: n.updated_at,
    reason: n.reason,
    revision: "n-" + n.id + "-" + seconds(n.updated_at),
    tier: 0,
    noteIDs: [n.id],
  };
}
export function queue(d: DataSet, prefs: Preferences, now = Date.now()): Item[] {
  const candidates: Item[] = [];
  for (const w of workflows(d)) {
    const r = w.base;
    if (r && failed(stateOf(r)) && r.actor?.login === d.login)
      candidates.push({
        ...runItem(r),
        id: "run:" + w.key,
        title: r.name + " failed on " + r.head_branch,
        tier: 1,
      });
  }
  for (const r of d.runs)
    if (r.status === "waiting" && d.deployments[r.id]?.some((e) => e.current_user_can_approve))
      candidates.push({
        ...runItem(r),
        id: "deploy:" + r.id,
        revision: "deploy-" + r.id,
        status: "Deployment approval",
        tier: 2,
      });
  for (const p of d.pulls) {
    if (p.isDraft) continue;
    const base = pullItem(p),
      rev = pullKey(p) + "@" + seconds(p.updatedAt) + "-";
    if (p.roles.includes("waiting"))
      candidates.push({
        ...base,
        tier: bots.includes(base.author ?? "") ? 4 : 3,
        direct: p.direct,
        status: "Review requested",
        revision: rev + "review",
        time: p.createdAt,
      });
    if (p.roles.includes("yours") && ready(p)) candidates.push({ ...base, tier: 4, revision: rev + "merge" });
    else if (p.roles.includes("yours") && (p.reviewDecision === "CHANGES_REQUESTED" || failed(checks(p))))
      candidates.push({ ...base, tier: 6, revision: rev + "changes" });
  }
  const subject = (n: Note) => (numberOf(n) ? n.repository.full_name + "#" + numberOf(n) : "thread:" + n.id);
  for (const n of d.notes)
    if (n.unread && !(prefs.snoozedThreads[n.id] > now) && ["mention", "team_mention"].includes(n.reason))
      candidates.push({ ...noteItem(n), id: subject(n), tier: 5 });
  candidates.sort(
    (a, b) =>
      a.tier - b.tier ||
      Number(!!b.direct) - Number(!!a.direct) ||
      a.time.localeCompare(b.time) ||
      a.id.localeCompare(b.id),
  );
  const ids = new Set<string>();
  return candidates.filter((i) => {
    if (ids.has(i.id) || excluded(i.repo, prefs)) return false;
    ids.add(i.id);
    for (const n of d.notes) {
      const ci =
        n.subject.type === "CheckSuite" &&
        i.tier === 1 &&
        n.repository.full_name === i.repo &&
        d.runs.some(
          (r) =>
            String(r.id) === i.target.id &&
            n.subject.title.startsWith(r.name + " workflow run ") &&
            n.subject.title.endsWith("for " + r.head_branch + " branch"),
        );
      if ((ci || subject(n) === i.id) && !i.noteIDs.includes(n.id)) i.noteIDs.push(n.id);
    }
    return !prefs.doneItems.includes(i.revision) && !(prefs.snoozedItems[i.id] > now);
  });
}
export function matches(item: Item, query: string) {
  return query
    .toLowerCase()
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .every((token) => {
      if (token.startsWith("repo:")) return item.repo.toLowerCase().includes(token.slice(5));
      if (token.startsWith("reason:"))
        return (item.reason ?? item.status).toLowerCase().includes(token.slice(7));
      if (token.startsWith("author:")) return (item.author ?? "").toLowerCase().includes(token.slice(7));
      if (/^#\d+$/.test(token)) return item.target.number === Number(token.slice(1));
      return [item.title, item.repo, item.author || "", item.status].join(" ").toLowerCase().includes(token);
    });
}
