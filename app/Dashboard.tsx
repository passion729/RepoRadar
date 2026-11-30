import { runGlyph } from "./icons";
import { computed, signal, Scroll, Text, View } from "nsh";
import { Btn, Label, color, font, ink, line, muted, surface } from "./controls";
import { Chip, Glyph, RunStrip, runPaint, shortRepo } from "./visuals";
import {
  age,
  bots,
  excluded,
  failed,
  passRate,
  remainingTime,
  runItem,
  runKey,
  stateOf,
  type Job,
  type Run,
  type Page,
  type Tone,
} from "./domain";
import {
  allQueue,
  allWorkflows,
  enqueue,
  clock,
  data,
  history,
  navigate,
  notes,
  openItem,
  running,
  scope,
} from "./store";
import { resource } from "./detailData";
import { api, prefs, writable } from "./services";

export const branchHistory = computed(() => {
  const repoRuns = new Map<string, Run[]>();
  for (const repo of data().repos) {
    const runs = data().runs.filter(
      (r) => r.repository.full_name === repo.full_name && r.head_branch === repo.default_branch,
    );
    repoRuns.set(
      repo.full_name,
      runs.sort((a, b) => a.created_at.localeCompare(b.created_at)),
    );
  }
  return repoRuns;
});
const scoped = (repo: string) => !scope() || repo === scope();
const activeHere = computed(() => running().filter((r) => scoped(r.repository.full_name)));
function metricData() {
  const reviews = allQueue().filter((i) => scoped(i.repo) && i.status === "Review requested");
  const failing = allWorkflows().filter(
    (w) => scoped(w.latest.repository.full_name) && failed(stateOf(w.latest)),
  );
  const runs = activeHere(),
    unread = notes().filter((n) => n.unread && scoped(n.repository.full_name));
  const mentions = unread.filter((n) => n.reason.includes("mention")).length;
  const botCount = unread.filter(
    (n) =>
      n.subject.type === "CheckSuite" ||
      data().pulls.some(
        (p) =>
          bots.includes(p.author?.login || "") &&
          p.url ===
            n.subject.url?.replace("api.github.com/repos/", "github.com/").replace("/pulls/", "/pull/"),
      ),
  ).length;
  const estimates = runs.map((r) => remainingTime(r, history()[runKey(r)] ?? data().runs, clock()));
  const minutes = Math.max(0, ...estimates.map((s) => Number(/about (\d+)/.exec(s)?.[1] || 0)));
  const entries: [number, string, string, Tone, Page, string][] = [
    [
      reviews.length,
      "Reviews waiting",
      reviews.length ? "oldest " + age(reviews[0].time, clock()) + " · " + shortRepo(reviews[0].repo) : "",
      "blue",
      "Now",
      "Reviews",
    ],
    [
      failing.length,
      "Failing workflows",
      failing
        .slice(0, 2)
        .map((w) => shortRepo(w.latest.repository.full_name) + " " + w.latest.name)
        .join(" · "),
      "red",
      "Actions",
      "Failing",
    ],
    [
      runs.length,
      "Running now",
      minutes ? "all done in about " + minutes + " min" : runs.length + " in progress",
      "amber",
      "Actions",
      "Running",
    ],
    [
      unread.length,
      "Unread",
      mentions + (mentions === 1 ? " mention · " : " mentions · ") + botCount + " from bots",
      "neutral",
      "Inbox",
      "Unread",
    ],
  ];
  return entries;
}
export function Metrics() {
  return (
    <View
      style={{
        height: 80,
        backgroundColor: surface(),
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: 8,
        borderBottomWidth: 1,
        borderColor: line(),
      }}
    >
      {metricData().map(([count, title, detail, t, p, f], index) => (
        <View style={{ flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center" }}>
          {index > 0 && <View style={{ width: 1, height: 36, backgroundColor: line() }} />}
          <View
            role="button"
            accessibilityLabel={title}
            onPress={() => navigate(p, scope(), f)}
            hoverStyle={{ backgroundColor: line() }}
            style={{
              minWidth: 0,
              flex: 1,
              flexDirection: "row",
              gap: 12,
              alignItems: "center",
              paddingHorizontal: 14,
              height: 62,
              borderRadius: 12,
            }}
          >
            <Text
              style={{
                ...font(17),
                fontWeight: "600",
                color: count ? (t === "neutral" ? ink() : color(t)) : muted(),
              }}
            >
              {count}
            </Text>
            <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
              <Label text={title} bold lines={1} />
              <Label text={count ? detail : "All clear"} offset={-1} dim lines={1} />
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}
function RunningRow(p: { run: Run }) {
  const r = () => p.run;
  const confirm = signal(false);
  const jobData = resource(
    () => [r().repository.full_name, r().id, r().updated_at, Math.floor(clock() / 60000)].join("|"),
    async (key) => {
      const [repo, id] = key.split("|");
      return await api<{ jobs: Job[]; total_count: number }>(
        "/repos/" + repo + "/actions/runs/" + id + "/jobs?per_page=100",
      );
    },
  );
  const jobs = () => jobData.value()?.jobs ?? [];
  const elapsed = () =>
    Math.max(0, Math.floor((clock() - Date.parse(r().run_started_at || r().created_at)) / 1000));
  const elapsedText = () => Math.floor(elapsed() / 60) + ":" + String(elapsed() % 60).padStart(2, "0");
  return (
    <View style={{ gap: 7, paddingVertical: 6, borderRadius: 6 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <View
          role="button"
          accessibilityLabel={r().name}
          onPress={() => openItem(runItem(r()))}
          hoverStyle={{ backgroundColor: line() }}
          style={{
            flex: 1,
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minHeight: 22,
            borderRadius: 4,
          }}
        >
          <Glyph name={runGlyph(stateOf(r()))} size={15} paint={runPaint(r())} />
          <Label text={shortRepo(r().repository.full_name)} bold />
          <Text style={{ ...font(-1), color: muted(), flex: 1, numberOfLines: 1 }}>
            {r().name + " · " + r().head_branch}
          </Text>
        </View>
        <View
          role="button"
          accessibilityLabel={"Cancel " + r().name}
          onPress={() => confirm.set(!confirm())}
          style={{ width: 24, height: 22, alignItems: "center", justifyContent: "center" }}
        >
          <Glyph name="close" size={13} paint={muted()} />
        </View>
      </View>
      <View style={{ paddingLeft: 20, gap: 5 }}>
        <View style={{ height: 5, backgroundColor: line(), borderRadius: 3, flexDirection: "row", gap: 2 }}>
          {jobs().map((j) => (
            <View
              style={{
                flex: 1,
                borderRadius: 2,
                backgroundColor:
                  j.conclusion === "success"
                    ? "#2da44e"
                    : failed(stateOf(j))
                      ? "#e5484d"
                      : j.status === "in_progress"
                        ? "#eaa125"
                        : line(),
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Label
            text={
              jobs().length
                ? jobs().filter((j) => j.status === "completed").length +
                  " of " +
                  (jobData.value()?.total_count ?? jobs().length) +
                  " jobs done"
                : r().status === "queued"
                  ? "Queued"
                  : "Running"
            }
            dim
            offset={-2}
          />
          <Label
            text={[elapsedText(), remainingTime(r(), history()[runKey(r())] ?? data().runs, clock())]
              .filter(Boolean)
              .join(" · ")}
            dim
            offset={-2}
          />
        </View>
        {confirm() && (
          <View style={{ flexDirection: "row", gap: 6 }}>
            <Btn
              title="Cancel run"
              danger
              disabled={!writable()}
              click={() => {
                const run = r();
                confirm.set(false);
                enqueue(
                  "Cancel run",
                  [
                    () =>
                      api(
                        "/repos/" + run.repository.full_name + "/actions/runs/" + run.id + "/cancel",
                        "POST",
                      ),
                  ],
                  runItem(run),
                );
              }}
            />
            <Btn title="Keep running" click={() => confirm.set(false)} />
          </View>
        )}
      </View>
    </View>
  );
}
export function Inspector() {
  const repos = computed(() => {
    if (scope()) return [scope()];
    const pinned = prefs().pinnedRepos.filter((r) => !excluded(r, prefs()));
    const recent = Array.from(branchHistory().entries())
      .filter(([r, runs]) => runs.length && !pinned.includes(r) && !excluded(r, prefs()))
      .sort((a, b) => b[1][b[1].length - 1].created_at.localeCompare(a[1][a[1].length - 1].created_at));
    return [...pinned, ...recent.slice(0, Math.max(0, 6 - pinned.length)).map(([r]) => r)];
  });
  return (
    <View style={{ flex: 1 }}>
      <Scroll style={{ flex: 1 }}>
        <View
          style={{
            paddingHorizontal: 18,
            paddingVertical: 16,
            gap: 8,
            borderBottomWidth: 1,
            borderColor: line(),
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
            <Label text="Running now" offset={3} bold />
            <Chip text={String(activeHere().length)} tone={activeHere().length ? "amber" : "neutral"} />
            <View style={{ flex: 1 }} />
            <Btn title="All runs" plain click={() => navigate("Actions", scope(), "Running")} />
          </View>
          {!activeHere().length && <Label text="Nothing running" dim offset={-1} />}
          {activeHere()
            .slice(0, 5)
            .map((r) => (
              <RunningRow run={r} />
            ))}
          {activeHere().length > 5 && (
            <Btn
              title={"+" + (activeHere().length - 5) + " more"}
              plain
              click={() => navigate("Actions", scope(), "Running")}
            />
          )}
        </View>
        <View style={{ paddingHorizontal: 18, paddingVertical: 16, gap: 8 }}>
          <View style={{ flexDirection: "row", gap: 7, alignItems: "center" }}>
            <Label text="Repository health" offset={3} bold />
            <Text style={{ ...font(-2), color: muted(), flex: 1, numberOfLines: 1 }}>
              last 16 runs on default branch
            </Text>
          </View>
          {repos().map((repo) => {
            const runs = () => branchHistory().get(repo)?.slice(-16) ?? [];
            const rate = () => passRate(runs());
            return (
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 19 }}>
                <Text style={{ ...font(-1), width: 104, color: ink(), numberOfLines: 1, fontWeight: "500" }}>
                  {shortRepo(repo)}
                </Text>
                <RunStrip runs={runs()} count={16} height={18} open={(r) => openItem(runItem(r))} />
                <Text
                  style={{
                    ...font(-1),
                    width: 36,
                    textAlign: "right",
                    color: color(
                      rate() === null ? "neutral" : rate()! >= 90 ? "green" : rate()! >= 75 ? "amber" : "red",
                    ),
                    fontWeight: "600",
                  }}
                >
                  {rate() === null ? "—" : rate() + "%"}
                </Text>
              </View>
            );
          })}
          {!repos().length && <Label text="No runs yet" dim />}
        </View>
      </Scroll>
      <View style={{ padding: 12, flexDirection: "row", alignItems: "center", gap: 7 }}>
        {[
          ["Passed", "#2da44e"],
          ["Failed", "#e5484d"],
          ["Running", "#eaa125"],
          ["Cancelled", "#73737b"],
        ].map(([name, paint]) => (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
            <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: paint }} />
            <Label text={name} dim offset={-3} />
          </View>
        ))}
        <View style={{ flex: 1 }} />
        <Label text="oldest → newest" offset={-3} dim />
      </View>
    </View>
  );
}
