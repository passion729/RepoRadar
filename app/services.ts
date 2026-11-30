import { signal } from "nsh";
import { account, prefs } from "./runtime";
import { credential, invalidateCredentials } from "./macOS";
import { excluded, type Repo, type Pull, type Run, type Note, type Deployment } from "./domain";
export * from "./runtime";
export const rate = signal<{ remaining: number; limit: number; reset: number } | null>(null);
export const scopes = signal<string[] | null>(null),
  pollSeconds = signal(60),
  blockedUntil = signal(0);
export function writable(inbox = false) {
  const granted = scopes();
  return (
    !granted?.length || granted.includes("repo") || granted.includes(inbox ? "notifications" : "public_repo")
  );
}
const cache = new Map<string, { etag: string; value: unknown }>();
let lastSession = -1;
export async function api<T>(path: string, method = "GET", body?: unknown, format = "json"): Promise<T> {
  if (!path.startsWith("/") || path.startsWith("//")) throw Error("Invalid GitHub path.");
  const session = account().session;
  if (lastSession !== session) {
    cache.clear();
    scopes.set(null);
    rate.set(null);
    pollSeconds.set(60);
    blockedUntil.set(0);
    lastSession = session;
  }
  const token = await credential();
  if (!token || session !== account().session) throw Error("Sign in to GitHub in Account settings.");
  const headers: Record<string, string> = {
    Authorization: "Bearer " + token,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "RepoRadar",
  };
  const cached = method === "GET" ? cache.get(path) : undefined;
  if (cached) headers["If-None-Match"] = cached.etag;
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch("https://api.github.com" + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (session !== account().session) throw Error("GitHub session changed.");
  const h = (key: string) => response.headers.get(key);
  if (h("X-RateLimit-Resource") === "core")
    rate.set({
      remaining: Number(h("X-RateLimit-Remaining")),
      limit: Number(h("X-RateLimit-Limit")),
      reset: Number(h("X-RateLimit-Reset")) * 1000,
    });
  if (h("X-OAuth-Scopes") !== null)
    scopes.set(
      (h("X-OAuth-Scopes") || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    );
  if (h("X-Poll-Interval")) pollSeconds.set(Math.max(60, Number(h("X-Poll-Interval"))));
  if (response.status === 304 && cached) return cached.value as T;
  if (!response.ok) {
    if (response.status === 401) invalidateCredentials();
    if (
      response.status === 429 ||
      (response.status === 403 && (h("Retry-After") || h("X-RateLimit-Remaining") === "0"))
    )
      blockedUntil.set(
        Math.max(
          Date.now() + 60000,
          h("Retry-After")
            ? Date.now() + Number(h("Retry-After")) * 1000
            : Number(h("X-RateLimit-Reset")) * 1000,
        ),
      );
    const info = (await response.json().catch(() => null)) as {
      message?: string;
      errors?: (string | { message?: string })[];
    } | null;
    throw Error(
      "GitHub " +
        response.status +
        " · " +
        [
          info?.message || response.statusText,
          ...(info?.errors ?? []).map((e) => (typeof e === "string" ? e : e.message)),
        ]
          .filter(Boolean)
          .join(": "),
    );
  }
  const text = await response.text();
  if (session !== account().session) throw Error("GitHub session changed.");
  const value = format === "text" ? text : text ? JSON.parse(text) : null;
  if (method === "GET" && h("ETag") && text.length < 1500000) {
    if (cache.size >= 512) cache.delete(cache.keys().next().value!);
    cache.set(path, { etag: h("ETag")!, value });
  }
  return value as T;
}
export async function gql<T>(query: string, variables: Record<string, unknown> = {}) {
  const r = await api<{ data?: T; errors?: { message: string }[] }>("/graphql", "POST", { query, variables });
  if (!r.data || r.errors?.length)
    throw Error(r.errors?.map((e) => e.message).join(" · ") || "Empty GitHub response.");
  return r.data;
}
export async function repositories(all = false): Promise<Repo[]> {
  const out: Repo[] = [],
    cutoff = all ? 0 : Date.now() - prefs().lookbackDays * 86400000;
  for (let page = 1; ; page++) {
    const batch = await api<Repo[]>(
      "/user/repos?affiliation=owner,collaborator,organization_member&sort=pushed&per_page=100&page=" + page,
    );
    out.push(...batch.filter((r) => !r.archived && (all || Date.parse(r.pushed_at) >= cutoff)));
    if (batch.length < 100 || (!all && Date.parse(batch[batch.length - 1].pushed_at) < cutoff)) break;
  }
  if (!all)
    for (const name of prefs().pinnedRepos)
      if (!out.some((r) => r.full_name === name) && !excluded(name, prefs())) {
        const repo = await api<Repo>("/repos/" + name).catch(() => null);
        if (repo) out.push(repo);
      }
  return all ? out : out.filter((r) => !excluded(r.full_name, prefs()));
}
export async function fetchPulls(): Promise<Pull[]> {
  const roles: Record<string, string> = {
    waiting: "review-requested",
    yours: "author",
    mentioned: "mentions",
    assigned: "assignee",
    direct: "user-review-requested",
  };
  const searches = Object.entries(roles)
    .map(
      ([k, q]) =>
        k + ':search(query:"is:pr is:open archived:false ' + q + ':@me",type:ISSUE,first:50){nodes{...P}}',
    )
    .join("\n");
  const result = await gql<Record<string, { nodes: (Pull | null)[] }>>(
    "query{" +
      searches +
      "} fragment P on PullRequest { id databaseId number title url createdAt updatedAt isDraft author {login} repository{nameWithOwner} mergeable mergeStateStatus reviewDecision additions deletions commits(last:1){nodes{commit{statusCheckRollup{state}}}} }",
  );
  const byID = new Map<string, Pull>();
  for (const role of Object.keys(roles))
    for (const p of result[role]?.nodes ?? [])
      if (p?.id) {
        const entry = byID.get(p.id) ?? { ...p, roles: [] };
        entry.roles.push(role);
        entry.direct = entry.roles.includes("direct");
        byID.set(p.id, entry);
      }
  return Array.from(byID.values());
}
export const fetchNotes = () => api<Note[]>("/notifications?all=true&per_page=100");
export const fetchRuns = async (repo: string) =>
  (await api<{ workflow_runs: Run[] }>("/repos/" + repo + "/actions/runs?per_page=30")).workflow_runs;
export async function fetchWorkflows(repos: Repo[], previous: Run[], disabled: string[]) {
  const runs: Run[] = [],
    off: string[] = [];
  const deployments: Record<string, Deployment[]> = {};
  for (let i = 0; i < repos.length; i += 8)
    await Promise.all(
      repos.slice(i, i + 8).map(async (repo) => {
        const name = repo.full_name;
        const latest = await fetchRuns(name).catch(() =>
          previous.filter((r) => r.repository.full_name === name),
        );
        runs.push(...latest);
        if (!latest.length) return;
        const list = await api<{ workflows: { id: number; state: string }[] }>(
          "/repos/" + name + "/actions/workflows?per_page=100",
        ).catch(() => null);
        off.push(
          ...(list
            ? list.workflows.filter((w) => w.state !== "active").map((w) => name + ":" + w.id)
            : disabled.filter((k) => k.startsWith(name + ":"))),
        );
        await Promise.all(
          latest
            .filter((r) => r.status === "waiting")
            .map(async (r) => {
              deployments[r.id] = await api<Deployment[]>(
                "/repos/" + name + "/actions/runs/" + r.id + "/pending_deployments",
              ).catch(() => []);
            }),
        );
      }),
    );
  return { runs, disabled: off, deployments };
}
