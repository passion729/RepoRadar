import { computed, List, signal, View } from "nsh";
import { Btn, Field, Label, Markdown, line, surface } from "./controls";
import { api, desktop, prefs, report, setPref, writable } from "./services";
import { done, enqueue, detailVersion, mute, sheet, data, openItem } from "./store";
import { pagesOf, resource, visibleEvents, type Event, type Issue } from "./detailData";
import { age, pretty, pullItem, runItem, type Item } from "./domain";
import { RepoSquare, Chip } from "./visuals";
import { listen } from "./commands";

export function Conversation(p: { item: Item; withHeader?: boolean }) {
  const issuePath = () => "/repos/" + p.item.repo + "/issues/" + p.item.target.number;
  const resourceKey = () => (p.item.target.number ? issuePath() + "|" + detailVersion() : "");
  const info = resource(resourceKey, (id) => api<Issue>(id.split("|")[0]));
  const timeline = resource(resourceKey, (id) =>
    pagesOf<Event>(id.split("|")[0] + "/timeline").then(visibleEvents),
  );
  const entries = computed<Event[]>(() => [
    ...(info.value()
      ? [
          {
            id: -1,
            event: "opened",
            body: info.value()!.body || "No description provided.",
            user: info.value()!.user,
            created_at: info.value()!.created_at,
          },
        ]
      : []),
    ...(timeline.value() ?? []),
  ]);
  const canClose = resource(
    () => (p.withHeader && p.item.target.number ? p.item.repo : ""),
    async (repo) =>
      (await api<{ permissions?: { push?: boolean; triage?: boolean } }>("/repos/" + repo)).permissions,
  );
  const closeAfter = signal(false);
  const key = () => p.item.target.id;
  const draft = () => prefs().replyDrafts[key()] || "";
  function reply() {
    const text = draft().trim(),
      item = p.item,
      path = issuePath(),
      draftID = key();
    if (!text || !writable()) return;
    const tasks: (() => Promise<unknown>)[] = [() => api(path + "/comments", "POST", { body: text })];
    if (closeAfter() && (canClose.value()?.push || canClose.value()?.triage))
      tasks.push(() => api(path, "PATCH", { state: "closed" }));
    if (prefs().doneAfterReply && writable(true))
      tasks.push(() => api("/notifications/threads/" + item.target.id, "DELETE"));
    enqueue("Reply sent", tasks, item, () => {
      if (prefs().replyDrafts[draftID]?.trim() === text)
        report(setPref("replyDrafts", { ...prefs().replyDrafts, [draftID]: "" }));
    });
  }
  listen((name) => {
    if (p.withHeader && name === "submit") reply();
  });
  function openRelated() {
    const related = data().pulls.find(
      (pull) => pull.repository.nameWithOwner === p.item.repo && pull.number === p.item.target.number,
    );
    if (related) {
      openItem(pullItem(related));
      return;
    }
    const hint = /^(.+) workflow run \w+ for (.+) branch$/.exec(p.item.title);
    const run =
      hint &&
      data()
        .runs.filter(
          (r) => r.repository.full_name === p.item.repo && r.name === hint[1] && r.head_branch === hint[2],
        )
        .sort(
          (a, b) =>
            Math.abs(Date.parse(a.updated_at) - Date.parse(p.item.time)) -
            Math.abs(Date.parse(b.updated_at) - Date.parse(p.item.time)),
        )[0];
    if (run) openItem(runItem(run));
    else desktop("open", { url: p.item.url });
  }
  return (
    <View style={{ flex: 1, gap: 8, padding: 12 }}>
      {p.withHeader && (
        <View style={{ gap: 5 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <RepoSquare repo={p.item.repo} />
            <Label
              text={p.item.repo + (p.item.target.number ? " #" + p.item.target.number : "")}
              dim
              offset={-1}
            />
            <Chip text={p.item.status} tone={p.item.tone} />
          </View>
          <Label text={p.item.title} offset={8} bold />
          <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
            {(info.value()?.pull_request ||
              data().notes.find((n) => n.id === p.item.target.id)?.subject.type === "CheckSuite") && (
              <Btn
                title={info.value()?.pull_request ? "Open pull request" : "Open workflow run"}
                click={openRelated}
              />
            )}
            <Btn title="Open in GitHub" click={() => desktop("open", { url: p.item.url })} />
            <Btn title="Done" disabled={!writable(true)} click={() => done(p.item)} />
            <Btn title="Snooze…" click={() => sheet.set("Snooze")} />
            <Btn title="Mute" disabled={!writable(true)} click={() => mute(p.item)} />
          </View>
        </View>
      )}
      {!!(info.failure() || timeline.failure()) && (
        <Label text={info.failure() || timeline.failure()} tone="red" />
      )}
      {info.loading() && <Label text="Loading conversation…" dim />}
      <List
        each={entries()}
        keyExtractor={(e, n) => e.node_id || String(e.id ?? n)}
        estimatedItemSize={94}
        style={{ flex: 1 }}
        contentStyle={{ gap: 8, padding: 4 }}
      >
        {(e) => (
          <View style={{ padding: 14, gap: 8, borderRadius: 10, backgroundColor: surface() }}>
            <Label
              text={
                (e().user?.login || e().actor?.login || "GitHub") +
                " · " +
                pretty(e().state || e().event || "commented") +
                (e().created_at ? " · " + age(e().created_at!) : "")
              }
              bold
              offset={-1}
            />
            {!!e().body && <Markdown value={e().body!} />}
            {e().label && <Label text={e().label!.name} />}
            {e().assignee && <Label text={"@" + e().assignee!.login} />}
            {e().requested_reviewer && <Label text={"@" + e().requested_reviewer!.login} />}
            {e().source?.issue && (
              <Btn
                title={e().source!.issue!.title}
                click={() => desktop("open", { url: e().source!.issue!.html_url })}
              />
            )}
          </View>
        )}
      </List>
      {p.withHeader && !!p.item.target.number && (
        <View style={{ gap: 5, borderTopWidth: 1, borderColor: line(), paddingTop: 8 }}>
          <Field
            label="Write a reply…"
            multi
            value={draft()}
            change={(s) => report(setPref("replyDrafts", { ...prefs().replyDrafts, [key()]: s }))}
          />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <Btn title="Reply" disabled={!draft().trim() || !writable()} primary click={reply} />
            {(canClose.value()?.push || canClose.value()?.triage) && (
              <Btn
                title="Close after replying"
                selected={closeAfter()}
                click={() => closeAfter.set(!closeAfter())}
              />
            )}
          </View>
        </View>
      )}
    </View>
  );
}
