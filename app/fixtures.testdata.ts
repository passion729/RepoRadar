import type { Note, Pull, Repo, Run } from "./domain";
export const repo: Repo = {
  full_name: "octo/demo",
  default_branch: "main",
  pushed_at: "2026-11-29T12:00:00Z",
  archived: false,
};
export const run: Run = {
  id: 17,
  workflow_id: 8,
  name: "Build",
  display_title: "Release candidate",
  run_number: 7,
  html_url: "https://github.com/octo/demo/actions/runs/17",
  head_branch: "main",
  head_sha: "123",
  status: "completed",
  conclusion: "failure",
  created_at: repo.pushed_at,
  updated_at: repo.pushed_at,
  actor: { login: "ada" },
  repository: repo,
};
export const pull: Pull = {
  id: "PR_one",
  databaseId: 7,
  number: 3,
  title: "Review the migration",
  url: "https://github.com/octo/demo/pull/3",
  author: { login: "lin" },
  repository: { nameWithOwner: "octo/demo" },
  createdAt: repo.pushed_at,
  updatedAt: repo.pushed_at,
  isDraft: false,
  mergeStateStatus: "BLOCKED",
  mergeable: "MERGEABLE",
  additions: 5,
  deletions: 1,
  roles: [],
};
export const note: Note = {
  id: "21",
  reason: "mention",
  unread: true,
  repository: repo,
  updated_at: repo.pushed_at,
  subject: {
    type: "Issue",
    title: "Please check docs",
    url: "https://api.github.com/repos/octo/demo/issues/12",
  },
};
