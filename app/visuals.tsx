import { Text, View } from "nsh";
import { Button } from "nsh/base";
import { color, dark, font, ink, line } from "./controls";
import { failed, stateOf, type Run, type Tone } from "./domain";

import { Glyph, type GlyphName } from "./icons";
export { Glyph, type GlyphName } from "./icons";

export function Tool(p: { name: GlyphName; label: string; click: () => void; disabled?: boolean }) {
  return (
    <Button
      accessibilityLabel={p.label}
      tooltip={<Text style={{ ...font(-1), color: ink() }}>{p.label}</Text>}
      onPress={p.click}
      disabled={p.disabled}
      focusVisibleStyle={{ borderColor: color("blue") }}
      hoverStyle={{ backgroundColor: line() }}
      style={{
        width: 30,
        borderWidth: 1,
        borderColor: "transparent",
        height: 28,
        borderRadius: 12,
        justifyContent: "center",
        alignItems: "center",
        opacity: p.disabled ? 0.45 : 1,
      }}
    >
      <Glyph name={p.name} size={17} paint={ink()} />
    </Button>
  );
}
export const shortRepo = (name: string) => name.split("/").pop() || name;
export function RepoSquare(p: { repo: string; size?: number }) {
  const palette = ["#45454e", "#2da44e", "#8250df", "#e5484d", "#0670da", "#6b6b73", "#c27a00"];
  const paint = () => {
    let hash = 0;
    for (const c of p.repo) hash = (Math.imul(hash, 31) + c.codePointAt(0)!) >>> 0;
    return palette[hash % palette.length];
  };
  return (
    <View
      style={{
        width: p.size ?? 18,
        height: p.size ?? 18,
        flexShrink: 0,
        borderRadius: (p.size ?? 18) * 0.28,
        backgroundColor: paint(),
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text style={{ fontSize: (p.size ?? 18) * 0.56, color: "#ffffff", fontWeight: "700" }}>
        {shortRepo(p.repo).slice(0, 1).toUpperCase()}
      </Text>
    </View>
  );
}
export const tint = (t: Tone) =>
  ({
    blue: "rgba(52,132,230,0.19)",
    red: "rgba(222,71,76,0.19)",
    green: "rgba(45,164,78,0.19)",
    purple: "rgba(137,86,224,0.19)",
    amber: "rgba(224,145,18,0.19)",
    neutral: line(),
  })[t];
export function Chip(p: { text: string; tone?: Tone; solid?: boolean }) {
  return (
    <View
      style={{
        borderRadius: 12,
        paddingHorizontal: 7,
        height: 18,
        justifyContent: "center",
        alignItems: "center",
        backgroundColor: p.solid ? (p.tone === "red" ? "#d83a45" : "#0060cc") : tint(p.tone ?? "neutral"),
      }}
    >
      <Text
        style={{
          ...font(-2),
          fontWeight: "600",
          numberOfLines: 1,
          color: p.solid ? "#fff" : color(p.tone ?? "neutral"),
        }}
      >
        {p.text}
      </Text>
    </View>
  );
}
export const runPaint = (r: Run) =>
  r.conclusion === "success"
    ? "#2da44e"
    : failed(stateOf(r))
      ? "#e5484d"
      : r.status !== "completed"
        ? "#eaa125"
        : "#6b6b73";
export function RunStrip(p: {
  runs: Run[];
  count: number;
  height: number;
  compact?: boolean;
  open?: (r: Run) => void;
}) {
  const cells = () => {
    const runs = p.runs.slice(-p.count);
    return [...Array<undefined>(p.count - runs.length).fill(undefined), ...runs];
  };
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: p.compact ? 2 : 3,
        flex: p.compact ? undefined : 1,
      }}
    >
      {cells().map((r) => (
        <View
          role={r && p.open ? "button" : undefined}
          accessibilityLabel={r && p.open ? "Run " + r.run_number + ", " + stateOf(r) : undefined}
          onPress={r && p.open ? () => p.open!(r) : undefined}
          style={{
            height: p.height,
            width: p.compact ? 4 : undefined,
            flex: p.compact ? undefined : 1,
            maxWidth: p.compact ? 4 : 12,
            borderRadius: p.compact ? 1 : 3,
            backgroundColor: r ? runPaint(r) : dark() ? "#36363b" : "#e1e1e5",
          }}
        />
      ))}
    </View>
  );
}
