import { appInfo, Clipboard, Notifications, openUrl, signal, Storage } from "nsh";
import { checkForUpdate, downloadUpdate, installOnQuit, promptForUpdate } from "nsh/updater";
import { defaults, type Preferences } from "./domain";
import * as mac from "./macOS";
export interface Account {
  signedIn: boolean;
  source: string;
  session: number;
}
export const prefs = signal<Preferences>({ ...defaults }),
  account = signal<Account>({ signedIn: false, source: "signedOut", session: 0 }),
  initialized = signal(false);
export const error = signal(""),
  accountError = signal(""),
  activationCode = signal("");
export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
export const report = (promise: Promise<unknown>) => {
  void promise.catch((e) => error.set(message(e)));
};
export async function initialize() {
  try {
    const old = await mac.preferences();
    prefs.set(old.prefs);
    const signedIn = await mac.initializeCredentials(old.source);
    account.set({ signedIn, source: mac.accountSource(), session: 1 });
  } catch (e) {
    error.set(message(e));
  } finally {
    initialized.set(true);
  }
}
export async function setPref<K extends keyof Preferences>(key: K, value: Preferences[K]) {
  const next = { ...prefs(), [key]: value };
  prefs.set(next);
  await Storage.setItem("preferences", JSON.stringify(next));
}
export const cliAccount = mac.cliAccount,
  fonts = mac.fonts;
let authID = 0;
function session(signedIn: boolean) {
  account.set({ signedIn, source: mac.accountSource(), session: account().session + 1 });
  activationCode.set("");
}
export async function auth(op: string, token = "") {
  const id = ++authID;
  activationCode.set("");
  accountError.set("");
  switch (op) {
    case "cancel":
      return;
    case "signOut":
      await mac.signOut();
      session(false);
      await Notifications.closeAll();
      return;
    case "token":
      await mac.saveToken(token);
      session(true);
      break;
    case "cli":
      await mac.useCLI();
      session(true);
      break;
    case "device": {
      const code = await mac.deviceCode();
      if (id !== authID) return;
      activationCode.set(code.user_code);
      void mac
        .pollDevice(code, () => id === authID)
        .then(() => {
          if (id === authID) session(true);
        })
        .catch((e) => {
          if (id === authID) {
            accountError.set(message(e));
            activationCode.set("");
          }
        });
      return;
    }
  }
}
export const updateOptions = signal({
  available: !appInfo().development,
  checks: true,
  installs: true,
  version: appInfo().version || "Development",
});
export async function loadUpdates() {
  const raw = await Storage.getItem("updateOptions");
  if (raw) updateOptions.set({ ...updateOptions(), ...JSON.parse(raw) });
}
export async function updateOption(key: "checks" | "installs", value: boolean) {
  const next = { ...updateOptions(), [key]: value };
  updateOptions.set(next);
  await Storage.setItem("updateOptions", JSON.stringify({ checks: next.checks, installs: next.installs }));
}
export async function checkUpdates(automatic = false) {
  if (!updateOptions().available || (automatic && !updateOptions().checks)) return;
  if (!automatic) {
    await promptForUpdate({});
    return;
  }
  const update = await checkForUpdate();
  if (update?.canInstall && updateOptions().installs) {
    await downloadUpdate();
    await installOnQuit();
  }
}
export type DesktopArgs = Record<string, unknown>;
let route: (op: string, a: DesktopArgs) => void = () => {};
export function setDesktopRouter(fn: typeof route) {
  route = fn;
}
export function desktop(op: string, a: DesktopArgs = {}) {
  if (op === "open") {
    const url = String(a.url || "");
    if (/^https?:\/\//i.test(url)) report(openUrl(url));
  } else if (op === "copy") report(Clipboard.writeText(String(a.text || "")));
  else if (op === "notify")
    report(Notifications.show({ id: String(a.id), title: String(a.title), body: String(a.body) }));
  else if (op === "tray") report(Notifications.setBadge(Number(a.count) || 0));
  else route(op, a);
}
