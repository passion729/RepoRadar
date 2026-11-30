import { expect, open, test, type StubRequest } from "nsh/test";
import { defaults } from "./domain";
import { repo, pull, note, run } from "./fixtures.testdata";
function network(req: StubRequest) {
  const path = req.url.replace("https://api.github.com", "").split("?")[0];
  if (path === "/user") return { body: { login: "ada" } };
  if (path === "/user/repos") return { body: [repo] };
  if (path === "/notifications") return { body: [note] };
  if (path.endsWith("/actions/runs")) return { body: { workflow_runs: [run] } };
  if (path.endsWith("/actions/workflows")) return { body: { workflows: [{ id: 8, state: "active" }] } };
  if (path.endsWith("/jobs"))
    return {
      body: { jobs: [{ id: 5, name: "Compile", status: "completed", conclusion: "failure", steps: [] }] },
    };
  if (path.endsWith("/logs")) return { body: "##[error]Compile failed" };
  if (path.endsWith("/files"))
    return { body: [{ filename: "index.ts", additions: 1, deletions: 1, patch: "@@ -1 +1 @@\n-a\n+b" }] };
  if (path.endsWith("/requested_reviewers")) return { body: { teams: [] } };
  if (path === "/graphql") {
    const q = JSON.parse(req.body || "{}").query as string;
    if (q.includes("query PullDetail"))
      return {
        body: {
          data: {
            repository: {
              viewerPermission: "WRITE",
              squashMergeAllowed: true,
              pullRequest: {
                ...pull,
                headRefName: "feature",
                baseRefName: "main",
                body: "Migration notes",
                files: { nodes: [] },
                latestReviews: { nodes: [] },
                reviewRequests: { nodes: [] },
                commits: { nodes: [] },
              },
            },
          },
        },
      };
    if (q.includes("mutation")) return { body: { data: { ok: true } } };
    return {
      body: {
        data: {
          waiting: { nodes: [pull] },
          direct: { nodes: [pull] },
          mentioned: { nodes: [] },
          assigned: { nodes: [] },
          yours: { nodes: [] },
        },
      },
    };
  }
  if (path.endsWith("/issues/12"))
    return {
      body: {
        title: note.subject.title,
        body: "Opening comment",
        created_at: repo.pushed_at,
        user: { login: "lin" },
      },
    };
  if (path.endsWith("/timeline"))
    return { body: [{ id: 1, event: "commented", body: "Conversation response", actor: { login: "ada" } }] };
  return { body: [] };
}
function launch(signedIn = false, width = 1200) {
  // A signed-out launch needs no GitHub or Keychain fixture and also runs on the real macOS host.
  if (!signedIn)
    return open("./App.tsx", {
      platform: "macos",
      width,
      height: 800,
      storage: { preferences: JSON.stringify(defaults), credentialSource: "signedOut" },
    });
  // Signed-in tests isolate every subprocess and GitHub request.
  return open("./App.tsx", {
    platform: "macos",
    width,
    height: 800,
    clock: { time: Date.parse("2026-11-30T00:00:00Z") },
    storage: {
      preferences: JSON.stringify({ ...defaults, autoReadSeconds: 0, pinnedRepos: ["octo/demo"] }),
      credentialSource: "githubCLI",
    },
    modules: { process: { run: () => ({ code: 0, stdout: "test-fixture", stderr: "" }) } },
    network: {
      "GET https://api.github.com/*": network,
      "POST https://api.github.com/*": network,
      "PATCH https://api.github.com/*": network,
      "DELETE https://api.github.com/*": network,
    },
  });
}
test("sign-in opens an independent NSH settings window", async () => {
  const app = await launch();
  await app.waitFor("label:Account settings");
  await app.press("label:Account settings");
  expect(app.window("settings").state()?.visible).toBe(true);
});
test("closing the dashboard preserves its tray lifetime", async () => {
  const app = await launch();
  await app.window("main").pressClose();
  expect(app.window("main").state()?.visible).toBe(false);
});
test("the dashboard renders a ranked queue from GitHub responses", async () => {
  const app = await launch(true);
  await app.waitFor("label:Build failed on main");
  expect(app.shows("label:Review the migration")).toBe(true);
});
test("repository navigation and pull files use the selected subject", async () => {
  const app = await launch(true);
  await app.waitFor("label:Build failed on main");
  await app.press("label:Pull Requests");
  await app.press("label:Review the migration");
  await app.waitFor("text:Migration notes");
  await app.press("label:Files");
  await app.waitFor("label:index.ts");
  await app.press("label:Mark viewed");
  await app.waitFor("label:Mark unviewed");
});
test("a reply draft persists and an undone reply sends no comment", async () => {
  const app = await launch(true);
  await app.waitFor("label:Build failed on main");
  await app.press("label:Inbox");
  await app.press("label:Please check docs");
  await app.waitFor("text:Conversation response");
  await app.type("label:Write a reply…", "draft");
  expect(JSON.parse(app.storage().preferences).replyDrafts["21"]).toBe("draft");
  await app.press("label:Reply");
  await app.press("label:Undo");
  await app.clock!.runFor(4100);
  expect(app.requests().some((r) => r.url.endsWith("/issues/12/comments"))).toBe(false);
});
test("a job graph opens an inline log and a standalone NSH log window", async () => {
  const app = await launch(true);
  await app.waitFor("label:Build failed on main");
  await app.press("label:Actions");
  await app.press("label:Build");
  await app.waitFor("label:Compile, Failure");
  await app.press("label:Compile, Failure");
  await app.waitFor("text:Compile failed");
  await app.press("label:Open log window");
  expect(app.window("log-5").state()?.visible).toBe(true);
});

test("expanding a Now item keeps repository health beside the queue", async () => {
  const app = await launch(true);
  await app.waitFor("label:Build failed on main");
  await app.press("label:Review the migration");
  await app.waitFor("label:Open full page");
  expect(app.shows("text:Repository health")).toBe(true);
  await app.press("label:Reviews waiting");
  expect(app.shows("label:Review the migration")).toBe(true);
  expect(app.shows("label:Build failed on main")).toBe(false);
});
test("a narrow dashboard opens health on demand", async () => {
  const app = await launch(true);
  await app.setViewport(960, 700);
  await app.waitFor("label:Build failed on main");
  expect(app.shows("text:Repository health")).toBe(false);
  await app.press("label:Running and health");
  await app.waitFor("text:Repository health");
});

test("Actions keeps its selected filter when the toolbar collapses", async () => {
  const app = await launch(true);
  await app.waitFor("label:Build failed on main");
  await app.press("label:Actions");
  await app.press("label:Running, 0 workflows");
  expect(app.shows("label:Build")).toBe(false);
  await app.setViewport(960, 700);
  await app.waitFor("label:Filter, Running");
  await app.setViewport(1280, 800);
  await app.waitFor("label:Running, 0 workflows");
  expect(app.shows("label:Build")).toBe(false);
  await app.press("label:Failing, 1 workflow");
  await app.waitFor("label:Build");
});
