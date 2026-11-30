import { Image } from "nsh";
import { failed } from "./domain";
import activity from "./icons/activity.svg";
import inbox from "./icons/inbox.svg";
import gitPullRequest from "./icons/git-pull-request.svg";
import bolt from "./icons/bolt.svg";
import sidebarLeft from "./icons/sidebar-left.svg";
import sidebarRight from "./icons/sidebar-right.svg";
import search from "./icons/search.svg";
import refresh from "./icons/refresh.svg";
import gitRepo from "./icons/git-repo.svg";
import layers from "./icons/layers.svg";
import bell from "./icons/bell.svg";
import bellOff from "./icons/bell-off.svg";
import plus from "./icons/plus.svg";
import gitMerge from "./icons/git-merge.svg";
import circleCheck from "./icons/circle-check.svg";
import xCircle from "./icons/x-circle.svg";
import close from "./icons/close.svg";
import clock from "./icons/clock.svg";
import user from "./icons/user.svg";
import contrast from "./icons/contrast.svg";
import settings from "./icons/settings.svg";
import externalLink from "./icons/external-link.svg";
import loaderCircle from "./icons/loader-circle.svg";
import minusCircle from "./icons/minus-circle.svg";
import atSign from "./icons/at-sign.svg";
import shieldCheck from "./icons/shield-check.svg";
import checkbox from "./icons/checkbox.svg";
import checkboxChecked from "./icons/checkbox-checked.svg";
import chevronRight from "./icons/chevron-right.svg";
import chevronDown from "./icons/chevron-down.svg";

const assets = {
  Now: activity,
  Inbox: inbox,
  "Pull Requests": gitPullRequest,
  Actions: bolt,
  sidebar: sidebarLeft,
  inspector: sidebarRight,
  search,
  refresh,
  repositories: gitRepo,
  group: layers,
  bell,
  bellOff,
  plus,
  merge: gitMerge,
  check: circleCheck,
  failure: xCircle,
  close,
  clock,
  person: user,
  appearance: contrast,
  settings,
  external: externalLink,
  running: loaderCircle,
  neutral: minusCircle,
  mention: atSign,
  approval: shieldCheck,
  unchecked: checkbox,
  checked: checkboxChecked,
  expand: chevronRight,
  dropdown: chevronDown,
} as const;
export type GlyphName = keyof typeof assets;

export function runGlyph(status: string): GlyphName {
  const state = status.toLowerCase().replace(/ /g, "_");
  if (failed(state)) return "failure";
  if (state === "success") return "check";
  if (state === "in_progress" || state === "running") return "running";
  if (["waiting", "pending", "queued", "requested"].includes(state)) return "clock";
  return "neutral";
}

export function Glyph(p: { name: GlyphName; size?: number; paint: string }) {
  return (
    <Image
      src={assets[p.name]}
      accessible={false}
      fadeDuration={0}
      style={{
        width: p.size ?? 16,
        height: p.size ?? 16,
        flexShrink: 0,
        objectFit: "contain",
        tintColor: p.paint,
      }}
    />
  );
}
