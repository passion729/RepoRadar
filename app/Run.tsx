import { runGlyph } from "./icons";
import { Canvas, computed, List, Scroll, signal, Text, View, type ListRef } from "nsh";
import { Btn, Choice, Field, Label, color, font, ink, line, muted, selected, surface } from "./controls";
import { api, desktop, writable } from "./services";
import { data, detailVersion, enqueue } from "./store";
import { resource, workflowFile } from "./detailData";
import { graph, parseJobs, parseLog, type LogLine } from "./workflow";
import { active, failed, pretty, stateOf, tone, type Item, type Job, type Run } from "./domain";
import { RepoSquare, Chip, Glyph } from "./visuals";
import { listen } from "./commands";

function AnsiLine(p: { line: LogLine }) {
  const colors = ["neutral", "red", "green", "amber", "blue", "purple", "blue", "neutral"] as const;
  const chunks = () => {
    let shade = ink();
    return (p.line.ansi || p.line.text).split(/(\x1b\[[0-9;]*m)/).flatMap((s) => {
      if (!s.startsWith("\x1b[")) return [{ s, shade }];
      for (const v of s.slice(2, -1).split(";").map(Number)) {
        if (v === 0 || v === 39) shade = ink();
        else if (v >= 30 && v <= 37) shade = color(colors[v - 30]);
        else if (v >= 90 && v <= 97) shade = color(colors[v - 90]);
      }
      return [];
    });
  };
  return (
    <View style={{ flexDirection: "row", gap: 8, paddingVertical: 2, alignItems: "flex-start" }}>
      <Text style={{ ...font(-2, true), width: 42, color: muted(), textAlign: "right" }}>
        {p.line.number}
      </Text>
      <Text
        style={{
          ...font(-1, true),
          flex: 1,
          color: p.line.kind === "error" ? "#ff8f94" : p.line.kind === "warning" ? "#f1ac48" : "#e4e4ea",
        }}
      >
        {p.line.ansi
          ? chunks().map((c) => <Text style={{ color: c.shade }}>{c.s}</Text>)
          : p.line.text || " "}
      </Text>
    </View>
  );
}
export function LogPane(p: { repo: string; job: Job; standalone?: boolean }) {
  const section = signal("All steps"),
    onlyErrors = signal(false),
    query = signal("");
  const log = resource(
    () => p.repo + "|" + p.job.id + "|" + (p.standalone ? 0 : detailVersion()),
    async (key) => {
      const [repo, id] = key.split("|");
      const root = "/repos/" + repo;
      const [raw, annotations] = await Promise.all([
        api<string>(root + "/actions/jobs/" + id + "/logs", "GET", undefined, "text"),
        api<{ message: string; path: string; start_line: number }[]>(
          root + "/check-runs/" + id + "/annotations",
        ).catch(() => []),
      ]);
      return { lines: parseLog(raw, p.job.steps), annotations };
    },
  );
  const sections = () => ["All steps", ...new Set(log.value()?.lines.map((l) => l.section))];
  const errors = () => log.value()?.lines.filter((l) => l.kind === "error") ?? [];
  const lines = computed(() => {
    const q = query().toLowerCase(),
      all = log.value()?.lines ?? [],
      keep = new Set<number>();
    if (onlyErrors())
      for (const l of all)
        if (l.kind === "error") for (let n = l.number - 2; n <= l.number + 2; n++) keep.add(n);
    return all.filter(
      (l) =>
        (section() === "All steps" || l.section === section()) &&
        (!onlyErrors() || keep.has(l.number)) &&
        (!q || l.text.toLowerCase().includes(q)),
    );
  });
  let list: ListRef | undefined;
  const go = (num: number) => {
    section.set("All steps");
    query.set("");
    onlyErrors.set(false);
    const index = lines().findIndex((l) => l.number === num);
    if (index >= 0) list?.scrollToIndex({ index, animated: false, viewPosition: 0.3 });
  };
  const trackHeight = signal(1);
  const markers = computed(() =>
    lines().flatMap((line, index) =>
      line.kind === "error" || line.kind === "warning" ? [{ index, kind: line.kind }] : [],
    ),
  );
  function scrollToMark(y: number) {
    const span = Math.max(1, lines().length - 1),
      at = Math.round((y / trackHeight()) * span);
    const nearest = markers().reduce<number | null>(
      (best, mark) => (best === null || Math.abs(mark.index - at) < Math.abs(best - at) ? mark.index : best),
      null,
    );
    const index =
      nearest !== null && (Math.abs(nearest - at) * trackHeight()) / span < 6
        ? nearest
        : Math.max(0, Math.min(span, at));
    list?.scrollToIndex({ index, animated: false, viewPosition: 0.3 });
  }
  return (
    <View style={{ flex: 1, padding: 10, gap: 6 }}>
      <Label text={p.job.name} bold />
      <View style={{ flexDirection: "row", gap: 5, alignItems: "center", flexWrap: "wrap" }}>
        <Choice label="Log section" value={section()} options={sections()} change={section.set} />
        <Btn
          title="Errors with context"
          selected={onlyErrors()}
          disabled={!errors().length}
          click={() => onlyErrors.set(!onlyErrors())}
        />
        {!p.standalone && (
          <Btn
            title="Open log window"
            click={() =>
              desktop("log", { repo: p.repo, job: p.job, title: p.job.name, key: p.repo + "/" + p.job.id })
            }
          />
        )}
        <Btn
          title="Re-run job"
          disabled={!writable() || p.job.status !== "completed"}
          click={() => {
            const root = "/repos/" + p.repo + "/actions/jobs/" + p.job.id;
            enqueue("Re-run job", [() => api(root + "/rerun", "POST")]);
          }}
        />
      </View>
      <Field label="Find in log" value={query()} change={query.set} />
      {log.loading() && <Label text="Loading job log…" dim />}
      {!!log.failure() && (
        <Label
          text={log.failure() + " · The log may have expired or the job may still be running."}
          tone="amber"
        />
      )}
      {(log.value()?.annotations ?? []).slice(0, 3).map((a) => (
        <Label text={a.path + ":" + a.start_line + " · " + a.message} tone="red" lines={2} />
      ))}
      {!!errors().length && (
        <View style={{ flexDirection: "row", gap: 4, alignItems: "center" }}>
          <Label text="Errors" dim offset={-1} />
          {errors()
            .slice(0, 8)
            .map((l) => (
              <Btn title={"L" + l.number} click={() => go(l.number)} />
            ))}
        </View>
      )}
      <View
        style={{ flex: 1, flexDirection: "row", padding: 8, borderRadius: 12, backgroundColor: "#17171b" }}
      >
        <List
          ref={(r) => {
            list = r;
          }}
          each={lines()}
          keyExtractor={(l) => String(l.number)}
          estimatedItemSize={20}
          style={{ flex: 1 }}
        >
          {(l) => <AnsiLine line={l()} />}
        </List>
        {lines().length > 1 && (
          <View
            accessibilityLabel="Log overview"
            role="button"
            onLayout={(e) => trackHeight.set(Math.max(1, e.bounds.size.height))}
            onPress={(e) => scrollToMark(e.position.y)}
            style={{ width: 12, backgroundColor: surface(), borderRadius: 6 }}
          >
            <Canvas
              style={{ flex: 1 }}
              draw={(ctx) => {
                const span = Math.max(1, lines().length - 1);
                for (const m of markers()) {
                  ctx.fillStyle = color(m.kind === "error" ? "red" : "amber");
                  ctx.fillRect(2, ((trackHeight() - 2) * m.index) / span, 8, 2);
                }
              }}
            />
          </View>
        )}
      </View>
    </View>
  );
}
export function RunPage(p: { item: Item; run?: Run }) {
  const key = () => p.item.repo + "|" + p.item.target.id + "|" + detailVersion();
  const model = resource(key, async (k) => {
    const [repo, id] = k.split("|"),
      base = "/repos/" + repo + "/actions/runs/" + id;
    const cached = p.run ?? data().runs.find((r) => String(r.id) === id);
    const r = cached ?? (await api<Run>(base));
    const [jobs, yaml, deployments] = await Promise.all([
      (async () => {
        const jobs: Job[] = [];
        for (let n = 1; ; n++) {
          const b = await api<{ jobs: Job[] }>(base + "/jobs?per_page=100&page=" + n);
          jobs.push(...b.jobs);
          if (b.jobs.length < 100) return jobs;
        }
      })(),
      workflowFile(r).catch(() => ""),
      r.status === "waiting"
        ? api<{ environment: { id: number; name: string }; current_user_can_approve: boolean }[]>(
            base + "/pending_deployments",
          )
        : Promise.resolve([]),
    ]);
    return { r, jobs, groups: graph(jobs, parseJobs(yaml)), deployments };
  });
  const jobID = signal(p.item.target.job || 0),
    zoom = signal(1),
    width = signal(500),
    expanded = signal<string[]>([]),
    danger = signal(""),
    reason = signal("");
  const groups = () => model.value()?.groups ?? [];
  const columns = () => Array.from(new Set(groups().map((g) => g.level))).sort((a, b) => a - b);
  const chosen = () => model.value()?.jobs.find((j) => j.id === jobID());
  const positions = computed(() => {
    const result = new Map<string, { x: number; y: number; h: number }>();
    for (const col of columns()) {
      let y = 8;
      for (const g of groups().filter((g) => g.level === col)) {
        const h = 34 + (g.jobs.length > 4 && !expanded().includes(g.id) ? 1 : g.jobs.length) * 31;
        result.set(g.id, { x: col * 211 + 8, y, h });
        y += h + 12;
      }
    }
    return result;
  });
  const graphWidth = () => Math.max(206, columns().length * 211);
  const graphHeight = () => Math.max(80, ...Array.from(positions().values()).map((pt) => pt.y + pt.h + 6));
  const changeZoom = (v: number) => zoom.set(Math.min(1.8, Math.max(0.35, v)));
  function runAction(op: string) {
    const m = model.value(),
      item = p.item,
      base = "/repos/" + item.repo + "/actions/runs/" + item.target.id;
    if (!m || !writable()) return;
    if (op === "cancel") {
      if (active(m.r)) danger.set("Cancel run");
      return;
    }
    if ((op === "rerun" && !failed(stateOf(m.r))) || (op === "rerunAll" && active(m.r))) return;
    enqueue(
      op === "rerun" ? "Re-run failed jobs" : "Re-run all jobs",
      [() => api(base + (op === "rerun" ? "/rerun-failed-jobs" : "/rerun"), "POST")],
      item,
    );
  }
  listen((cmd) => {
    if (["rerun", "rerunAll", "cancel"].includes(cmd)) runAction(cmd);
    if (cmd === "zoomIn") changeZoom(zoom() + 0.1);
    if (cmd === "zoomOut") changeZoom(zoom() - 0.1);
  });
  function confirm() {
    const op = danger(),
      m = model.value(),
      base = "/repos/" + p.item.repo + "/actions/runs/" + p.item.target.id,
      comment = reason();
    if (!m || !writable()) return;
    if (op === "Cancel run") enqueue(op, [() => api(base + "/cancel", "POST")], p.item);
    else {
      const ids = m.deployments.filter((e) => e.current_user_can_approve).map((e) => e.environment.id);
      if (!ids.length) return;
      enqueue(
        op,
        [
          () =>
            api(base + "/pending_deployments", "POST", {
              environment_ids: ids,
              state: op === "Approve deployment" ? "approved" : "rejected",
              comment,
            }),
        ],
        p.item,
      );
    }
    danger.set("");
    reason.set("");
  }
  return (
    <View style={{ flex: 1, padding: 18, gap: 9 }}>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <RepoSquare repo={p.item.repo} />
        <Label text={p.item.repo} dim />
        <Chip text={p.item.status} tone={p.item.tone} />
      </View>
      <Label text={model.value()?.r.display_title || p.item.title} bold offset={8} />
      <Label
        text={
          model.value()
            ? model.value()!.r.name +
              "  #" +
              model.value()!.r.run_number +
              "  ·  " +
              model.value()!.r.head_branch
            : "Loading workflow…"
        }
        dim
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
        <Btn title="Open in GitHub" click={() => desktop("open", { url: p.item.url })} />
        <Btn
          title="Re-run failed jobs"
          disabled={!writable() || !model.value() || !failed(stateOf(model.value()!.r))}
          click={() => runAction("rerun")}
        />
        {model.value() &&
          (active(model.value()!.r) ? (
            <Btn title="Cancel run…" disabled={!writable()} click={() => runAction("cancel")} />
          ) : (
            <Btn title="Re-run all jobs" disabled={!writable()} click={() => runAction("rerunAll")} />
          ))}
        {model.value()?.deployments.some((e) => e.current_user_can_approve) &&
          ["Approve deployment", "Reject deployment"].map((s) => (
            <Btn title={s + "…"} disabled={!writable()} click={() => danger.set(s)} />
          ))}
      </View>
      {!!danger() && (
        <View style={{ gap: 5, padding: 8, backgroundColor: surface() }}>
          <Label text={danger() + " for this run?"} bold />
          {danger() !== "Cancel run" && (
            <Field label="Deployment comment" value={reason()} change={reason.set} />
          )}
          <View style={{ flexDirection: "row", gap: 5 }}>
            <Btn title="Confirm" danger click={confirm} />
            <Btn title="Go back" click={() => danger.set("")} />
          </View>
        </View>
      )}
      {!!model.failure() && <Label text={model.failure()} tone="red" />}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        <Glyph name="Actions" paint={muted()} />
        <Label text="Jobs" offset={3} bold />
        <View style={{ flex: 1 }} />
        <Btn title="−" label="Zoom out" click={() => changeZoom(zoom() - 0.1)} />
        <Label text={Math.round(zoom() * 100) + "%"} dim />
        <Btn title="+" label="Zoom in" click={() => changeZoom(zoom() + 0.1)} />
        <Btn title="Fit" click={() => changeZoom((width() - 16) / graphWidth())} />
        {chosen() && <Btn title="Close log" click={() => jobID.set(0)} />}
      </View>
      <View
        onLayout={(e) => width.set(e.bounds.size.width)}
        style={{ flex: chosen() ? 0 : 1, height: chosen() ? 160 : undefined, minHeight: 70 }}
      >
        <Scroll style={{ flex: 1 }}>
          <Scroll horizontal style={{ height: graphHeight() * zoom() }}>
            <View style={{ width: graphWidth() * zoom(), height: graphHeight() * zoom() }}>
              <Canvas
                style={{
                  position: "absolute",
                  left: 0,
                  top: 0,
                  width: graphWidth() * zoom(),
                  height: graphHeight() * zoom(),
                }}
                draw={(ctx) => {
                  const z = zoom();
                  ctx.lineWidth = 1.5;
                  for (const g of groups()) {
                    const end = positions().get(g.id)!;
                    for (const n of g.needs) {
                      const from = positions().get(n);
                      if (!from || from.x >= end.x) continue;
                      ctx.strokeStyle = g.jobs.some((j) => failed(stateOf(j))) ? color("red") : muted();
                      const x = (from.x + 183) * z,
                        y = (from.y + 16) * z,
                        xx = end.x * z,
                        yy = (end.y + 16) * z;
                      ctx.beginPath();
                      ctx.moveTo(x, y);
                      ctx.lineTo((x + xx) / 2, y);
                      ctx.lineTo((x + xx) / 2, yy);
                      ctx.lineTo(xx, yy);
                      ctx.stroke();
                    }
                  }
                }}
              />
              {groups().map((g) => (
                <View
                  style={{
                    position: "absolute",
                    left: positions().get(g.id)!.x * zoom(),
                    top: positions().get(g.id)!.y * zoom(),
                    width: 183 * zoom(),
                    borderRadius: 7,
                    borderColor: line(),
                    borderWidth: 1,
                    backgroundColor: surface(),
                    padding: 4 * zoom(),
                  }}
                >
                  <Text
                    style={{
                      ...font(-1),
                      fontSize: Math.max(8, 12 * zoom()),
                      fontWeight: "600",
                      color: ink(),
                      height: 25 * zoom(),
                      numberOfLines: 1,
                    }}
                  >
                    {g.name}
                  </Text>
                  {g.jobs.length > 4 && !expanded().includes(g.id) ? (
                    <Btn
                      title={g.jobs.length + " matrix jobs"}
                      trailingIcon="expand"
                      click={() => expanded.set([...expanded(), g.id])}
                    />
                  ) : (
                    g.jobs.map((j) => (
                      <View
                        role="button"
                        accessibilityLabel={j.name + ", " + pretty(stateOf(j))}
                        onPress={() => jobID.set(j.id)}
                        style={{
                          height: 31 * zoom(),
                          paddingHorizontal: 4,
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4 * zoom(),
                          borderRadius: 5,
                          backgroundColor: jobID() === j.id ? selected() : "transparent",
                        }}
                      >
                        <Glyph
                          name={runGlyph(stateOf(j))}
                          size={Math.max(9, 13 * zoom())}
                          paint={color(tone(stateOf(j)))}
                        />
                        <Text
                          style={{
                            flex: 1,
                            fontSize: Math.max(8, 12 * zoom()),
                            color: color(tone(stateOf(j))),
                            numberOfLines: 1,
                          }}
                        >
                          {pretty(stateOf(j)) + " · " + j.name}
                        </Text>
                      </View>
                    ))
                  )}
                </View>
              ))}
            </View>
          </Scroll>
        </Scroll>
      </View>
      {chosen() && <LogPane repo={p.item.repo} job={chosen()!} />}
    </View>
  );
}
