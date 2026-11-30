import { expect, test } from "nsh/test";
import {
  blank,
  passRate,
  remainingTime,
  defaults,
  excluded,
  matches,
  noteItem,
  pullItem,
  queue,
  workflows,
  type Job,
} from "./domain";
import { graph, parseJobs, parseLog } from "./workflow";
import { note, pull, repo, run } from "./fixtures.testdata";

const review = { ...pull, direct: true, roles: ["waiting"] };
const mention = {
  ...note,
  subject: { ...note.subject, type: "PullRequest", url: "https://api.github.com/repos/octo/demo/pulls/3" },
};
const dataset = () => ({
  ...blank(),
  login: "ada",
  repos: [repo],
  pulls: [review],
  notes: [mention],
  runs: [run],
});

test("a default-branch failure ranks before a review and its attached mention", () => {
  const ranked = queue(dataset(), defaults);
  expect(ranked.map((i) => i.tier)).toEqual([1, 3]);
  expect(ranked[1].noteIDs).toEqual([mention.id]);
});
test("finishing a review only hides the handled revision", () => {
  const data = dataset();
  const revision = queue(data, defaults)[1].revision;
  const prefs = { ...defaults, doneItems: [revision] };
  expect(queue(data, prefs).length).toBe(1);
  data.pulls[0] = { ...review, updatedAt: "2026-11-30T08:00:00Z" };
  expect(queue(data, prefs).length).toBe(2);
});
test("a snoozed mention becomes visible when its thread snooze expires", () => {
  const data = { ...blank(), notes: [note] };
  const prefs = { ...defaults, snoozedThreads: { [note.id]: 5000 } };
  expect(queue(data, prefs, 4999).length).toBe(0);
  expect(queue(data, prefs, 5000).length).toBe(1);
});
test("direct reviews outrank team reviews and drafts are omitted", () => {
  const data = {
    ...blank(),
    pulls: [{ ...review, number: 2, direct: false }, { ...review, number: 1, isDraft: true }, review],
  };
  expect(queue(data, defaults).map((i) => i.target.number)).toEqual([3, 2]);
});
test("search combines repository, author, exact number and free text", () => {
  expect(matches(pullItem(review), "repo:OCTO author:LIN #3 migration")).toBe(true);
  expect(matches(pullItem(review), "#30")).toBe(false);
  expect(matches(noteItem(note), "reason:mention docs")).toBe(true);
  expect(excluded(repo.full_name, { ...defaults, excludedOwners: ["OcTo"] })).toBe(true);
});
test("workflow health follows the default branch when a newer feature branch passes", () => {
  const feature = {
    ...run,
    id: 19,
    head_branch: "feature",
    conclusion: "success",
    created_at: "2026-11-30T12:00:00Z",
  };
  const data = { ...blank(), repos: [repo], runs: [run, feature] };
  const group = workflows(data)[0];
  expect(group.latest.id).toBe(19);
  expect(group.primary.id).toBe(run.id);
  expect(group.group).toBe("Needs attention");
  expect(workflows({ ...data, disabled: [group.key] })).toEqual([]);
});
test("job graph groups matrix runs and removes transitive edges", () => {
  const yaml =
    "jobs:\n  setup:\n    name: Setup\n  build:\n    name: Build\n    needs: setup\n  ship:\n    needs:\n      - setup\n      - build\n";
  const jobs = ["Setup", "Build (macOS)", "Build (Linux)", "ship"].map((name, id): Job => ({
    name,
    id,
    status: "completed",
    html_url: "",
    started_at: repo.pushed_at,
  }));
  const groups = graph(jobs, parseJobs(yaml));
  expect(groups.map((g) => g.level)).toEqual([0, 1, 2]);
  expect(groups[1].jobs.length).toBe(2);
  expect(groups[2].needs).toEqual(["build"]);
});
test("logs retain source line numbers and strip ANSI from searchable errors", () => {
  const raw =
    "##[group]Compile\n##[endgroup]\n2026-11-29T12:01:00Z ##[error]" +
    String.fromCharCode(27) +
    "[31mFailure" +
    String.fromCharCode(27) +
    "[0m";
  const lines = parseLog(raw, [
    { name: "Build", number: 1, status: "completed", started_at: repo.pushed_at },
  ]);
  expect(lines[1].number).toBe(3);
  expect(lines[1].section).toBe("Build");
  expect(lines[1].kind).toBe("error");
  expect(lines[1].text).toBe("Failure");
});

test("run estimates use successful durations and pass rates exclude cancelled jobs", () => {
  const ok = { ...run, conclusion: "success", created_at: "2026-11-29T11:54:00Z" };
  const live = { ...run, created_at: "2026-11-29T12:00:00Z", status: "in_progress", conclusion: null };
  expect(remainingTime(live, [ok, run], Date.parse("2026-11-29T12:02:00Z"))).toBe("about 4 min left");
  expect(passRate([ok, run, live, { ...run, conclusion: "cancelled" }])).toBe(50);
});
