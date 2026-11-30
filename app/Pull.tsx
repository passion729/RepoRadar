import { computed, List, Scroll, signal, Text, View } from "nsh";
import { DiffView } from "nsh/base";
import {
  Btn,
  Choice,
  Empty,
  Heading,
  Label,
  Markdown,
  Field,
  color,
  font,
  ink,
  muted,
  line,
  selected,
  surface,
} from "./controls";
import { api, desktop, prefs, report, setPref, writable } from "./services";
import { data, detailVersion, enqueue, openItem } from "./store";
import { automatic, pagesOf, pullSummary, resource, viewed, type Check, type FilePatch } from "./detailData";
import { age, pretty, runItem, tone, type Item, type Tone } from "./domain";
import { Conversation } from "./Conversation";
import { Chip, RepoSquare, Glyph, Tool } from "./visuals";
import { listen } from "./commands";

function CheckTimeline(p: { checks: Check[]; open: (c: Check) => void }) {
  const spans = computed(() =>
    p.checks
      .map((c) => ({ check: c, start: Date.parse(c.startedAt || ""), end: Date.parse(c.completedAt || "") }))
      .filter((t) => Number.isFinite(t.start) && t.end >= t.start),
  );
  const first = () => Math.min(...spans().map((v) => v.start)),
    elapsed = () => Math.max(1, Math.max(...spans().map((v) => v.end)) - first());
  return (
    <View style={{ gap: 5 }}>
      <Label text="Checks" bold />
      {!p.checks.length && <Label text="No checks reported" dim offset={-2} />}
      {p.checks.map((c) => {
        const t = () => spans().find((v) => v.check === c);
        return (
          <View
            role="button"
            accessibilityLabel={c.name || c.context || "Check"}
            onPress={() => p.open(c)}
            style={{ gap: 2 }}
          >
            <Label text={c.name || c.context || "Check"} offset={-2} lines={1} />
            {t() && (
              <View style={{ height: 5, borderRadius: 3, backgroundColor: line() }}>
                <View
                  style={{
                    marginLeft: (((t()!.start - first()) / elapsed()) * 95 + "%") as `${number}%`,
                    width: (Math.max(1, ((t()!.end - t()!.start) / elapsed()) * 95) + "%") as `${number}%`,
                    height: 5,
                    borderRadius: 3,
                    backgroundColor: color(tone(c.conclusion || c.state || "")),
                  }}
                />
              </View>
            )}
          </View>
        );
      })}
    </View>
  );
}
export function PullPage(p: { item: Item; compact?: boolean; trailing?: import("nsh").JSX.Element }) {
  const paneWidth = signal(600);
  const tab = signal("Overview"),
    mode = signal("Comment"),
    chosenMethod = signal(""),
    del = signal(false),
    confirm = signal(false),
    file = signal("");
  const path = () => "/repos/" + p.item.repo + "/pulls/" + p.item.target.number;
  const summary = resource(
    () => p.item.repo + "|" + p.item.target.number + "|" + detailVersion(),
    (key) => {
      const [repo, n] = key.split("|");
      return pullSummary(repo, Number(n));
    },
  );
  const teams = resource(
    () => path(),
    async (key) => (await api<{ teams?: { name: string }[] }>(key + "/requested_reviewers")).teams ?? [],
  );
  const patches = resource(
    () => (tab() === "Files" ? path() : ""),
    (key) => pagesOf<FilePatch>(key + "/files"),
  );
  const pr = () => summary.value()?.pullRequest;
  const own = () => pr()?.viewerDidAuthor || p.item.author === data().login;
  const canMerge = () =>
    writable() && ["WRITE", "MAINTAIN", "ADMIN"].includes(summary.value()?.viewerPermission || "");
  const methods = computed(() => [
    ...(summary.value()?.squashMergeAllowed ? ["squash"] : []),
    ...(summary.value()?.mergeCommitAllowed ? ["merge"] : []),
    ...(summary.value()?.rebaseMergeAllowed ? ["rebase"] : []),
  ]);
  const method = () => (methods().includes(chosenMethod()) ? chosenMethod() : methods()[0] || "squash");
  const ready = () => ["CLEAN", "HAS_HOOKS"].includes(pr()?.mergeStateStatus || "") && !pr()?.isDraft;
  const checks = () =>
    [...(pr()?.commits.nodes[0]?.commit.statusCheckRollup?.contexts.nodes ?? [])].sort(
      (a, b) =>
        Number(tone(b.conclusion || b.state || "") === "red") -
        Number(tone(a.conclusion || a.state || "") === "red"),
    );
  const patch = () => patches.value()?.find((v) => v.filename === file()) ?? patches.value()?.[0];
  const viewedMap = signal<Record<string, boolean>>({});
  const viewedKey = () => p.item.target.id + "/" + patch()?.filename;
  const isViewed = () =>
    viewedMap()[viewedKey()] ??
    pr()?.files.nodes.find((f) => f.path === patch()?.filename)?.viewerViewedState === "VIEWED";
  const draftKey = () => "review:" + p.item.repo + "#" + p.item.target.number;
  const draft = () => prefs().replyDrafts[draftKey()] || "";
  function review(event = mode()) {
    if (!writable() || !pr() || (own() && event !== "Comment") || (!draft().trim() && event !== "Approve"))
      return;
    const body = draft().trim(),
      key = draftKey(),
      base = path(),
      item = p.item;
    enqueue(
      event + " review",
      [
        () =>
          api(base + "/reviews", "POST", {
            event: { Approve: "APPROVE", "Request changes": "REQUEST_CHANGES", Comment: "COMMENT" }[event],
            body,
          }),
      ],
      item,
      () => {
        if ((prefs().replyDrafts[key] || "").trim() === body)
          report(setPref("replyDrafts", { ...prefs().replyDrafts, [key]: "" }));
      },
    );
  }
  function merge() {
    const curr = pr(),
      base = path(),
      repo = p.item.repo,
      m = method();
    if (!curr || !ready() || !canMerge()) return;
    const tasks: (() => Promise<unknown>)[] = [
      () => api(base + "/merge", "PUT", { merge_method: m, sha: curr.headRefOid }),
    ];
    if (del() && curr.headRepository?.nameWithOwner === repo)
      tasks.push(() =>
        api(
          "/repos/" +
            repo +
            "/git/refs/heads/" +
            curr.headRefName.split("/").map(encodeURIComponent).join("/"),
          "DELETE",
        ),
      );
    confirm.set(false);
    enqueue("Merge pull request", tasks, p.item);
  }
  function checkAction(c: Check) {
    const run = data().runs.find((r) => r.id === c.checkSuite?.workflowRun?.databaseId);
    if (run) {
      const item = runItem(run);
      item.target.job = c.databaseId;
      openItem(item);
    } else if (c.checkSuite?.workflowRun?.databaseId) {
      const id = String(c.checkSuite.workflowRun.databaseId);
      openItem({
        ...p.item,
        id,
        target: { kind: "run", repo: p.item.repo, id, job: c.databaseId },
        title: c.name || "Workflow run",
        url: c.detailsUrl || p.item.url,
      });
    } else if (c.detailsUrl || c.targetUrl) desktop("open", { url: c.detailsUrl || c.targetUrl });
  }
  listen((name) => {
    if (name === "submit") review();
    if (name === "approve") review("Approve");
    if (name === "merge" && canMerge() && ready()) confirm.set(true);
  });
  if (p.compact)
    return (
      <View style={{ gap: 7 }}>
        <View style={{ flexDirection: "row", gap: 5, alignItems: "center" }}>
          <Chip
            text={checks().length ? checks().length + " checks" : "No checks"}
            tone={checks().some((c) => tone(c.conclusion || c.state || "") === "red") ? "red" : "neutral"}
          />
          {!!pr()?.reviewDecision && (
            <Chip text={pretty(pr()!.reviewDecision)} tone={tone(pr()!.reviewDecision)} />
          )}
        </View>
        <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
          {own() ? (
            <>
              <Btn
                title={confirm() ? "Confirm merge" : "Squash and merge"}
                primary
                positive
                disabled={!ready() || !canMerge() || !methods().includes("squash")}
                click={() => {
                  chosenMethod.set("squash");
                  if (confirm()) merge();
                  else confirm.set(true);
                }}
              />
              <Btn
                title="Delete branch"
                selected={del()}
                leadingIcon={del() ? "checked" : "unchecked"}
                click={() => del.set(!del())}
              />
              {confirm() && <Btn title="Cancel" click={() => confirm.set(false)} />}
            </>
          ) : (
            <Btn title="Approve" primary disabled={!writable() || !pr()} click={() => review("Approve")} />
          )}
          <View style={{ flex: 1 }} />
          {p.trailing}
        </View>
        {!!summary.failure() && <Label text={summary.failure()} dim offset={-1} />}
      </View>
    );
  return (
    <View
      onLayout={(e) => paneWidth.set(e.bounds.size.width)}
      style={{ flex: 1, paddingHorizontal: 20, paddingTop: 15, paddingBottom: 10, gap: 10 }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
        <RepoSquare repo={p.item.repo} />
        <Label text={p.item.repo + " · #" + p.item.target.number} offset={-1} dim />
        {pr() && <Chip text={pr()!.headRefName + " → " + pr()!.baseRefName} />}
        <View style={{ flex: 1 }} />
        <Tool name="external" label="Open in GitHub" click={() => desktop("open", { url: p.item.url })} />
      </View>
      <Label text={p.item.title} bold offset={8} />
      <Label
        text={
          (p.item.author || "GitHub") +
          " opened " +
          age(data().pulls.find((v) => v.id === p.item.target.id)?.createdAt || p.item.time) +
          " ago"
        }
        dim
        offset={-1}
      />
      {!!summary.failure() && <Label text={summary.failure()} tone="red" />}
      {pr() && (
        <View
          style={{ flexDirection: "row", backgroundColor: surface(), padding: 8, borderRadius: 12, gap: 5 }}
        >
          {(
            [
              [
                "Checks",
                checks().length
                  ? checks().filter((c) => /success|neutral|skipped/i.test(c.conclusion || c.state || ""))
                      .length +
                    "/" +
                    checks().length
                  : "No checks",
                checks().some((c) => tone(c.conclusion || c.state || "") === "red")
                  ? "red"
                  : checks().length
                    ? "green"
                    : "neutral",
              ],
              [
                "Reviews",
                pretty(pr()!.reviewDecision || "No review required"),
                pr()!.reviewDecision === "CHANGES_REQUESTED" ? "red" : "green",
              ],
              [
                "Branch",
                pr()!.mergeable === "CONFLICTING"
                  ? "Conflicts with " + pr()!.baseRefName
                  : pretty(pr()!.mergeStateStatus),
                pr()!.mergeable === "CONFLICTING" ? "red" : "green",
              ],
              ["Merge", ready() ? "Ready to merge" : "Blocked", ready() ? "green" : "neutral"],
            ] as [string, string, Tone][]
          ).map(([name, desc, t]) => (
            <View style={{ flex: 1, minWidth: 0, flexDirection: "row", gap: 6, alignItems: "center" }}>
              <Glyph
                name={
                  t === "green" ? "check" : t === "red" ? "failure" : name === "Merge" ? "clock" : "neutral"
                }
                paint={color(t)}
                size={15}
              />
              <View style={{ flex: 1, minWidth: 0 }}>
                <Label text={name} bold offset={-1} lines={1} />
                <Label text={desc} dim offset={-2} lines={1} />
              </View>
            </View>
          ))}
        </View>
      )}
      <View style={{ flexDirection: "row", gap: 15, borderBottomWidth: 1, borderColor: line() }}>
        {["Overview", "Files", "Checks", "Conversation"].map((v) => (
          <View
            role="button"
            accessibilityLabel={v}
            accessibilityState={{ selected: tab() === v }}
            onPress={() => tab.set(v)}
            style={{
              paddingVertical: 7,
              borderBottomWidth: 2,
              borderColor: tab() === v ? color("blue") : "transparent",
            }}
          >
            <Text style={{ ...font(-1), fontWeight: "600", color: tab() === v ? ink() : muted() }}>
              {v +
                (v === "Files" && pr()?.changedFiles
                  ? " " + pr()!.changedFiles
                  : v === "Checks" && checks().length
                    ? " " + checks().length
                    : "")}
            </Text>
          </View>
        ))}
      </View>
      {tab() === "Conversation" ? (
        <Conversation item={p.item} />
      ) : tab() === "Files" ? (
        <View style={{ flex: 1, gap: 6 }}>
          {patches.loading() && <Label text="Loading file changes…" dim />}
          {!!patches.failure() && <Label text={patches.failure()} tone="red" />}
          <List
            each={patches.value() ?? []}
            keyExtractor={(f) => f.filename}
            estimatedItemSize={28}
            style={{ height: Math.min(145, (patches.value()?.length || 0) * 32) }}
          >
            {(f) => (
              <View
                role="button"
                accessibilityLabel={f().filename}
                onPress={() => file.set(f().filename)}
                style={{
                  padding: 5,
                  backgroundColor: patch()?.filename === f().filename ? selected() : "transparent",
                }}
              >
                <Label
                  text={f().filename + "   +" + f().additions + " −" + f().deletions}
                  mono
                  lines={1}
                  offset={-1}
                />
              </View>
            )}
          </List>
          {patch() && (
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: "row", gap: 7 }}>
                <Btn
                  title={isViewed() ? "Mark unviewed" : "Mark viewed"}
                  disabled={!pr()}
                  click={() => {
                    const current = patch(),
                      key = viewedKey(),
                      set = !isViewed(),
                      id = pr()?.id;
                    if (current && id)
                      report(
                        viewed(id, current.filename, set).then(() =>
                          viewedMap.set({ ...viewedMap(), [key]: set }),
                        ),
                      );
                  }}
                />
                <Btn title="Comment on GitHub" click={() => desktop("open", { url: patch()!.blob_url })} />
              </View>
              {patch()!.patch ? (
                <DiffView
                  patch={patch()!.patch}
                  layout="unified"
                  fontFamily={prefs().monoFontFamily || undefined}
                  fontSize={prefs().fontSize - 1}
                  style={{ flex: 1 }}
                />
              ) : (
                <Empty title="Binary file or diff unavailable" />
              )}
            </View>
          )}
        </View>
      ) : tab() === "Checks" ? (
        <Scroll style={{ flex: 1 }} contentStyle={{ gap: 6 }}>
          {!checks().length && <Label text="No checks reported" dim />}
          {checks().map((c) => (
            <Btn
              title={pretty(c.conclusion || c.state || c.status) + " · " + (c.name || c.context)}
              click={() => checkAction(c)}
            />
          ))}
        </Scroll>
      ) : (
        <Scroll style={{ flex: 1 }} contentStyle={{ gap: 8 }}>
          {summary.loading() && <Label text="Loading pull request…" dim />}
          {pr() && (
            <View style={{ gap: 9 }}>
              {(ready() || pr()!.mergeStateStatus === "BEHIND" || summary.value()?.autoMergeAllowed) && (
                <View style={{ gap: 5, padding: 8, borderRadius: 8 }}>
                  <Label
                    text={pr()!.changedFiles + " files   +" + pr()!.additions + " −" + pr()!.deletions}
                    dim
                  />
                  <View style={{ flexDirection: "row", gap: 5, flexWrap: "wrap" }}>
                    <Choice
                      label="Merge method"
                      value={method()}
                      options={methods()}
                      change={chosenMethod.set}
                      disabled={!canMerge()}
                    />
                    <Btn title="Merge…" disabled={!canMerge() || !ready()} click={() => confirm.set(true)} />
                    {pr()!.mergeStateStatus === "BEHIND" && (
                      <Btn
                        title="Update branch"
                        disabled={!canMerge()}
                        click={() => {
                          const base = path(),
                            sha = pr()!.headRefOid;
                          enqueue(
                            "Update branch",
                            [() => api(base + "/update-branch", "PUT", { expected_head_sha: sha })],
                            p.item,
                          );
                        }}
                      />
                    )}
                    {summary.value()?.autoMergeAllowed && (
                      <Btn
                        title={pr()!.autoMergeRequest ? "Disable auto-merge" : "Enable auto-merge"}
                        disabled={!canMerge()}
                        click={() => {
                          const curr = pr()!,
                            m = method();
                          enqueue(
                            "Change auto-merge",
                            [() => automatic(curr.id, !curr.autoMergeRequest, m)],
                            p.item,
                          );
                        }}
                      />
                    )}
                  </View>
                  {confirm() && (
                    <View style={{ gap: 5 }}>
                      <Label text={"Merge #" + p.item.target.number + " using " + method() + "?"} />
                      {pr()!.headRepository?.nameWithOwner === p.item.repo && (
                        <Btn
                          title="Delete head branch after merge"
                          selected={del()}
                          click={() => del.set(!del())}
                        />
                      )}
                      <View style={{ flexDirection: "row", gap: 5 }}>
                        <Btn title="Confirm merge" primary click={merge} />
                        <Btn title="Cancel" click={() => confirm.set(false)} />
                      </View>
                    </View>
                  )}
                </View>
              )}
              <View
                style={{
                  flexDirection: paneWidth() >= 590 ? "row" : "column",
                  alignItems: "flex-start",
                  gap: 20,
                }}
              >
                <View style={{ flex: paneWidth() >= 590 ? 1 : undefined, minWidth: 0 }}>
                  <Markdown value={pr()!.body || "No description provided."} />
                </View>
                <View
                  style={{ width: paneWidth() >= 590 ? Math.min(240, paneWidth() * 0.27) : "100%", gap: 5 }}
                >
                  <CheckTimeline checks={checks()} open={checkAction} />
                  <Heading text="Reviewers" />
                  {pr()!.latestReviews.nodes.map((r) => (
                    <Label text={(r.author?.login || "Reviewer") + " · " + pretty(r.state)} />
                  ))}
                  {pr()!
                    .reviewRequests.nodes.flatMap((r) =>
                      r.requestedReviewer?.login ? [r.requestedReviewer.login] : [],
                    )
                    .concat(teams.value()?.map((t) => t.name) ?? [])
                    .map((v) => (
                      <Label text={v + " · Requested"} />
                    ))}
                  {!pr()!.latestReviews.nodes.length &&
                    !pr()!.reviewRequests.nodes.length &&
                    !teams.value()?.length && <Label text="No reviews yet." dim offset={-2} />}
                </View>
              </View>
            </View>
          )}
        </Scroll>
      )}
      <View
        style={{
          gap: 8,
          padding: 10,
          borderRadius: 14,
          backgroundColor: surface(),
          borderWidth: 1,
          borderColor: line(),
        }}
      >
        <Field
          label="Review summary…"
          multi
          value={draft()}
          change={(s) => report(setPref("replyDrafts", { ...prefs().replyDrafts, [draftKey()]: s }))}
        />
        <View style={{ flexDirection: "row", gap: 6 }}>
          <Choice
            label="Review type"
            value={own() ? "Comment" : mode()}
            options={own() ? ["Comment"] : ["Comment", "Approve", "Request changes"]}
            change={mode.set}
          />
          <Btn
            title="Submit review"
            primary
            disabled={!pr() || !writable() || (!draft().trim() && mode() !== "Approve")}
            click={() => review(own() ? "Comment" : mode())}
          />
        </View>
      </View>
    </View>
  );
}
