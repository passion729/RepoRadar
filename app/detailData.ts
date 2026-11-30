import { effect, signal, untracked } from "nsh";
import { account, api, gql, message } from "./services";
import type { Run, User } from "./domain";

export function resource<T>(key: () => string, load: (key: string) => Promise<T>) {
  const value = signal<T | null>(null),
    failure = signal(""),
    loading = signal(false);
  effect(() => {
    const id = key(),
      session = account().session;
    let live = true;
    value.set(null);
    failure.set("");
    loading.set(!!id);
    if (id)
      void untracked(() => load(id))
        .then(
          (v) => {
            if (live && session === account().session) value.set(v);
          },
          (e) => {
            if (live) failure.set(message(e));
          },
        )
        .finally(() => {
          if (live) loading.set(false);
        });
    return () => {
      live = false;
    };
  });
  return { value, failure, loading };
}
export interface FilePatch {
  filename: string;
  status: string;
  additions: number;
  deletions: number;
  patch?: string;
  blob_url: string;
}
export interface Check {
  startedAt?: string | null;
  completedAt?: string | null;
  name?: string;
  context?: string;
  status?: string;
  state?: string;
  conclusion?: string;
  databaseId?: number;
  detailsUrl?: string;
  targetUrl?: string;
  checkSuite?: { workflowRun?: { databaseId: number } };
}
export interface Summary {
  viewerPermission: string;
  squashMergeAllowed: boolean;
  mergeCommitAllowed: boolean;
  rebaseMergeAllowed: boolean;
  autoMergeAllowed: boolean;
  pullRequest: {
    id: string;
    body: string;
    title: string;
    isDraft: boolean;
    viewerDidAuthor: boolean;
    headRefOid: string;
    headRefName: string;
    headRepository?: { nameWithOwner: string };
    baseRefName: string;
    mergeable: string;
    mergeStateStatus: string;
    reviewDecision: string;
    autoMergeRequest: unknown;
    reviewRequests: { nodes: { requestedReviewer?: { login?: string; name?: string } }[] };
    latestReviews: { nodes: { state: string; author?: User }[] };
    commits: { nodes: { commit: { statusCheckRollup?: { contexts: { nodes: Check[] } } } }[] };
    files: { nodes: { path: string; viewerViewedState: string; additions: number; deletions: number }[] };
    changedFiles: number;
    additions: number;
    deletions: number;
  };
}
export async function pullSummary(repo: string, number: number) {
  const [owner, name] = repo.split("/");
  const result = await gql<{ repository: Summary }>(
    `
    query PullDetail($owner: String!, $name: String!, $number: Int!) {
      repository(owner: $owner, name: $name) {
        viewerPermission squashMergeAllowed mergeCommitAllowed rebaseMergeAllowed autoMergeAllowed
        pullRequest(number: $number) {
          id body title isDraft viewerDidAuthor headRefOid headRefName headRepository { nameWithOwner }
          baseRefName mergeable mergeStateStatus reviewDecision autoMergeRequest { enabledAt }
          reviewRequests(first: 50) { nodes { requestedReviewer { ... on User { login } ... on Bot { login } } } }
          latestReviews(first: 50) { nodes { state author { login } } }
          files(first: 100) { nodes { path viewerViewedState additions deletions } }
          changedFiles additions deletions
          commits(last: 1) {
            nodes {
              commit {
                statusCheckRollup {
                  contexts(first: 100) {
                    nodes {
                      ... on CheckRun { name status conclusion databaseId detailsUrl startedAt completedAt checkSuite { workflowRun { databaseId } } }
                      ... on StatusContext { context state targetUrl }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }`,
    { owner, name, number },
  );
  return result.repository;
}
export async function pagesOf<T>(path: string): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; ; page++) {
    const batch = await api<T[]>(path + (path.includes("?") ? "&" : "?") + "per_page=100&page=" + page);
    all.push(...batch);
    if (batch.length < 100) return all;
  }
}
export interface Issue {
  title: string;
  body?: string;
  state: string;
  user?: User;
  created_at: string;
  html_url: string;
  labels: { name: string }[];
  pull_request?: unknown;
}
export interface Event {
  id?: number;
  node_id?: string;
  event?: string;
  body?: string;
  created_at?: string;
  submitted_at?: string;
  user?: User;
  actor?: User;
  state?: string;
  source?: { issue?: { title: string; number: number; html_url: string; pull_request?: unknown } };
  html_url?: string;
  label?: { name: string };
  assignee?: User;
  requested_reviewer?: User;
}
export function visibleEvents(events: Event[]) {
  return events.filter(
    (e) =>
      e.body?.trim() ||
      e.source?.issue ||
      [
        "closed",
        "reopened",
        "merged",
        "assigned",
        "labeled",
        "review_requested",
        "reviewed",
        "renamed",
        "ready_for_review",
      ].includes(e.event || ""),
  );
}
export async function viewed(id: string, path: string, set: boolean) {
  const name = set ? "markFileAsViewed" : "unmarkFileAsViewed",
    type = set ? "MarkFileAsViewedInput" : "UnmarkFileAsViewedInput";
  return gql("mutation($input:" + type + "!){" + name + "(input:$input){clientMutationId}}", {
    input: { pullRequestId: id, path },
  });
}
export async function automatic(id: string, enabled: boolean, method: string) {
  const name = enabled ? "enablePullRequestAutoMerge" : "disablePullRequestAutoMerge",
    type = enabled ? "EnablePullRequestAutoMergeInput" : "DisablePullRequestAutoMergeInput";
  return gql("mutation($input:" + type + "!){" + name + "(input:$input){clientMutationId}}", {
    input: { pullRequestId: id, ...(enabled ? { mergeMethod: method.toUpperCase() } : {}) },
  });
}
export async function workflowFile(r: Run) {
  if (!r.path || !r.head_sha) return "";
  const p = r.path.split("@")[0].split("/").map(encodeURIComponent).join("/");
  const v = await api<{ content: string }>(
    "/repos/" + r.repository.full_name + "/contents/" + p + "?ref=" + encodeURIComponent(r.head_sha),
  );
  return new TextDecoder().decode(
    Uint8Array.from(atob(v.content.replace(/\s/g, "")), (c) => c.charCodeAt(0)),
  );
}
