import { colorScheme, Text, View, type InputRef } from "nsh";
import { Button, Input, TextView } from "nsh/base";
import { Menu } from "nsh/desktop";
import { desktop, prefs } from "./services";
import { Glyph, type GlyphName } from "./icons";
import type { Tone } from "./domain";

export const navigationGlass = {
  glassEffect: "regular",
  backdropFilter: "blur(18px)",
  borderRadius: 16,
} as const;

export const dark = () => colorScheme() === "dark";
export const bg = () => (dark() ? "#1e1e22" : "#fafafb"),
  surface = () => (dark() ? "#303035" : "#f1f1f4"),
  line = () => (dark() ? "rgba(255,255,255,0.095)" : "rgba(0,0,0,0.085)");
export const ink = () => (dark() ? "#f1f2f5" : "#20232a"),
  muted = () => (dark() ? "#a9a9b3" : "#5b5b63"),
  selected = () => (dark() ? "#242e3c" : "#e9f1fb");
export const color = (t: Tone) =>
  ({
    blue: dark() ? "#91c5ff" : "#0058b5",
    red: dark() ? "#ff9c9e" : "#ae2134",
    green: dark() ? "#7cdaa0" : "#166738",
    amber: dark() ? "#f6bc73" : "#844a00",
    purple: dark() ? "#c5acff" : "#6741a3",
    neutral: muted(),
  })[t];
export const font = (offset = 0, mono = false) => ({
  fontSize: Math.max(9, ((13 + offset) * (prefs().fontSize || 13)) / 13),
  fontFamily: (mono ? prefs().monoFontFamily : prefs().fontFamily) || (mono ? "Menlo" : undefined),
});
export function Label(p: {
  text: string;
  offset?: number;
  tone?: Tone;
  dim?: boolean;
  bold?: boolean;
  mono?: boolean;
  lines?: number;
}) {
  return (
    <Text
      style={{
        ...font(p.offset, p.mono),
        color: p.tone ? color(p.tone) : p.dim ? muted() : ink(),
        fontWeight: p.bold ? "600" : "400",
        numberOfLines: p.lines,
      }}
    >
      {p.text}
    </Text>
  );
}
export function Btn(p: {
  title: string;
  click: () => void;
  selected?: boolean;
  primary?: boolean;
  plain?: boolean;
  leadingIcon?: GlyphName;
  trailingIcon?: GlyphName;
  positive?: boolean;
  disabled?: boolean;
  danger?: boolean;
  label?: string;
}) {
  return (
    <Button
      accessibilityLabel={p.label ?? p.title}
      onPress={p.click}
      selected={p.selected}
      disabled={p.disabled}
      focusVisibleStyle={{ borderColor: color("blue") }}
      hoverStyle={{ backgroundColor: selected() }}
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 4,
        paddingHorizontal: 10,
        paddingVertical: 5,
        borderRadius: 14,
        borderWidth: 0,
        borderColor: p.primary ? color("blue") : line(),
        opacity: p.disabled ? 0.45 : 1,
        backgroundColor: p.plain
          ? "transparent"
          : p.primary
            ? p.positive
              ? "#1a7f37"
              : "#0060cc"
            : p.selected
              ? selected()
              : line(),
      }}
    >
      {p.leadingIcon && <Glyph name={p.leadingIcon} size={14} paint={ink()} />}
      {p.primary ? (
        <Text style={{ ...font(-0.5), fontWeight: "600", color: "#fff" }}>{p.title}</Text>
      ) : (
        <Label
          text={p.title}
          offset={-1}
          bold={p.selected || p.primary}
          tone={p.danger ? "red" : p.plain || p.selected ? "blue" : undefined}
        />
      )}
      {p.trailingIcon && <Glyph name={p.trailingIcon} size={12} paint={muted()} />}
    </Button>
  );
}
export function Choice(p: {
  label: string;
  value: string;
  options: string[];
  change: (s: string) => void;
  disabled?: boolean;
}) {
  return (
    <Btn
      title={p.value}
      trailingIcon="dropdown"
      label={p.label + ", " + p.value}
      disabled={p.disabled}
      click={() =>
        Menu.popup(
          p.options.map((label) => ({ label, checked: label === p.value, onSelect: () => p.change(label) })),
        )
      }
    />
  );
}
export function Field(p: {
  label: string;
  placeholder?: string;
  value: string;
  change: (s: string) => void;
  submit?: () => void;
  bare?: boolean;
  multi?: boolean;
  secure?: boolean;
  autofocus?: boolean;
  ref?: (v: InputRef) => void;
}) {
  return (
    <Input
      accessibilityLabel={p.label}
      placeholder={p.placeholder ?? p.label}
      value={p.value}
      onChange={(e) => p.change(e.value)}
      ref={p.ref}
      onSubmit={() => p.submit?.()}
      autoFocus={p.autofocus}
      multiline={p.multi}
      masked={p.secure}
      autoCorrect={false}
      autoCapitalize="none"
      style={{
        ...font(),
        color: ink(),
        backgroundColor: p.bare ? "transparent" : bg(),
        borderColor: line(),
        borderWidth: p.bare ? 0 : 1,
        borderRadius: 7,
        paddingHorizontal: p.bare ? 2 : 10,
        paddingVertical: p.bare ? 2 : 6,
        minHeight: p.multi ? 64 : p.bare ? 22 : 30,
        flexShrink: 1,
      }}
    />
  );
}
export function Empty(p: { title: string; note?: string; icon?: import("nsh").JSX.Element }) {
  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 7, padding: 20 }}>
      {p.icon}
      <Label text={p.title} bold offset={2} />
      {!!p.note && <Label text={p.note} dim />}
    </View>
  );
}
export function Markdown(p: { value: string }) {
  return (
    <TextView
      markdown={p.value}
      selectable
      onLinkPress={(e) => desktop("open", { url: e.url })}
      styles={{ root: { ...font(), color: ink() } }}
    />
  );
}
export function Heading(p: { text: string }) {
  return (
    <Text style={{ ...font(3), fontWeight: "700", color: ink(), marginTop: 8, marginBottom: 3 }}>
      {p.text}
    </Text>
  );
}
export function Strip(p: {
  values: string[];
  value: string;
  change: (s: string) => void;
  count?: (s: string) => number;
  caption?: (s: string) => string;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        borderRadius: 18,
        backgroundColor: line(),
        padding: 2,
        gap: 1,
      }}
    >
      {p.values.map((v) => (
        <Button
          accessibilityLabel={v}
          selected={p.value === v}
          onPress={() => p.change(v)}
          style={{
            borderRadius: 14,
            paddingHorizontal: 9,
            height: 24,
            justifyContent: "center",
            backgroundColor: p.value === v ? (dark() ? "#525258" : "#ffffff") : "transparent",
          }}
        >
          <Text
            style={{
              ...font(-1.5),
              numberOfLines: 1,
              fontWeight: p.value === v ? "600" : "500",
              color: p.value === v ? ink() : muted(),
            }}
          >
            {(p.caption?.(v) ?? v) + (p.count ? " " + p.count(v) : "")}
          </Text>
        </Button>
      ))}
    </View>
  );
}
