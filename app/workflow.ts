import type { Job } from "./domain";
export interface Declared {
  id: string;
  name: string;
  needs: string[];
}
export function parseJobs(yaml: string): Declared[] {
  const result: Declared[] = [],
    lines = yaml.split(/\r?\n/);
  const start = lines.findIndex((l) => /^jobs:\s*(?:#.*)?$/.test(l));
  if (start < 0) return result;
  let indent = 0,
    current: Declared | undefined,
    needsIndent = -1,
    propIndent = 0;
  for (const line of lines.slice(start + 1)) {
    const text = line.trim();
    if (!text || text.startsWith("#")) continue;
    const n = line.length - line.trimStart().length;
    if (n === 0) break;
    if (!indent) indent = n;
    if (n === indent) {
      const id = /^['"]?([\w.-]+)['"]?:/.exec(text)?.[1];
      current = id ? { id, name: id, needs: [] } : undefined;
      if (current) result.push(current);
      needsIndent = -1;
      propIndent = 0;
      continue;
    }
    if (!current) continue;
    if (!propIndent) propIndent = n;
    if (needsIndent >= 0 && n > needsIndent && text.startsWith("-")) {
      current.needs.push(text.slice(1).trim().replace(/['"]/g, ""));
      continue;
    }
    if (n !== propIndent) continue;
    needsIndent = -1;
    const value = text
      .slice(text.indexOf(":") + 1)
      .split(/\s+#/)[0]
      .trim()
      .replace(/^['"]|['"]$/g, "");
    if (text.startsWith("name:")) current.name = value;
    if (text.startsWith("needs:")) {
      needsIndent = n;
      current.needs = value
        .replace(/[\[\]'"]/g, "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    }
  }
  return result;
}
export interface JobGroup {
  id: string;
  name: string;
  needs: string[];
  jobs: Job[];
  level: number;
}
export function graph(jobs: Job[], declared: Declared[]): JobGroup[] {
  const groups = new Map<string, JobGroup>();
  for (const job of jobs) {
    const d = declared.find((d) =>
      [d.id, d.name.split("$" + "{{")[0].trim()].some(
        (n) =>
          n &&
          (job.name === n ||
            job.name.startsWith(n + " (") ||
            job.name.startsWith(n + " /") ||
            (n !== d.name && job.name.startsWith(n))),
      ),
    );
    const id = d?.id || job.name.replace(/\s*\(.+\)$/, "");
    const group = groups.get(id) ?? {
      id,
      name: d?.name.includes("$" + "{{") ? id : d?.name || id,
      needs: d?.needs ?? [],
      jobs: [],
      level: 0,
    };
    group.jobs.push(job);
    groups.set(id, group);
  }
  const levels = new Map<string, number>();
  function depth(id: string, seen: Set<string>): number {
    const prior = levels.get(id);
    if (prior !== undefined) return prior;
    if (seen.has(id)) return 0;
    const p = groups.get(id)?.needs.filter((k) => groups.has(k)) ?? [];
    const value = p.length ? 1 + Math.max(...p.map((k) => depth(k, new Set([...seen, id])))) : 0;
    levels.set(id, value);
    return value;
  }
  const values = Array.from(groups.values());
  for (const g of values) g.level = depth(g.id, new Set());
  // Omit an edge if a different direct prerequisite already depends on it.
  function ancestors(id: string, seen = new Set<string>()): Set<string> {
    if (seen.has(id)) return seen;
    seen.add(id);
    for (const k of groups.get(id)?.needs ?? []) ancestors(k, seen);
    return seen;
  }
  for (const g of values)
    g.needs = g.needs.filter(
      (k) => groups.has(k) && !g.needs.some((other) => other !== k && ancestors(other).has(k)),
    );
  return values.sort(
    (a, b) =>
      a.level - b.level ||
      declared.findIndex((d) => d.id === a.id) - declared.findIndex((d) => d.id === b.id),
  );
}
export interface LogLine {
  number: number;
  text: string;
  kind: string;
  section: string;
  ansi?: string;
}
export function parseLog(raw: string, steps: Job["steps"] = []): LogLine[] {
  let section = "Log",
    stepIndex = -1;
  const out: LogLine[] = [],
    timed = (steps ?? []).filter((s) => s.started_at).sort((a, b) => a.number - b.number);
  raw.split(/\r?\n/).forEach((v, i) => {
    const time = /^(\d{4}-\d\d-\d\dT\S+Z)\s/.exec(v);
    if (time) {
      v = v.slice(time[0].length);
      while (
        stepIndex + 1 < timed.length &&
        Date.parse(timed[stepIndex + 1].started_at!) <= Date.parse(time[1])
      )
        stepIndex++;
      if (stepIndex >= 0) section = timed[stepIndex].name;
    }
    const marker = /^(?:##\[(error|warning|group|endgroup)\]|\[(command)\])/.exec(v);
    if (marker?.[1] === "endgroup") return;
    const kind = marker?.[1] || marker?.[2] || "normal";
    if (marker) v = v.slice(marker[0].length);
    if (kind === "group" && !timed.length) section = v.trim() || "Log";
    const text = v.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
    out.push({ number: i + 1, text, kind, section, ansi: v !== text ? v : undefined });
  });
  return out;
}
