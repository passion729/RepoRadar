// System commands are invoked directly by the NSH process module, never through a shell.
import { run, spawn } from "process";
import { Clipboard, openUrl, Storage } from "nsh";
import { defaults, type Preferences } from "./domain";
const service = "com.reporadar.app",
  user = "github-token";
type Source = "keychain" | "githubCLI" | "signedOut";
let source: Source = "signedOut",
  cached: { token: string; expires: number } | undefined,
  ghPath = "";
const binaries = ["/opt/homebrew/bin/gh", "/usr/local/bin/gh", "gh"];
export async function gh(args: string[]) {
  for (const binary of ghPath ? [ghPath] : binaries) {
    try {
      const result = await run(binary, args, { timeoutMs: 12000 });
      ghPath = binary;
      return result.code === 0 ? result.stdout.trim() : "";
    } catch {
      if (ghPath === binary) ghPath = "";
    }
  }
  return "";
}
export async function cliAccount() {
  const raw = await gh(["auth", "status", "--hostname", "github.com", "--json", "hosts"]);
  if (!raw) return "";
  const info = JSON.parse(raw) as {
    hosts?: Record<string, { active: boolean; state: string; login: string }[]>;
  };
  return info.hosts?.["github.com"]?.find((a) => a.active && a.state === "success")?.login || "";
}
function invalidate() {
  cached = undefined;
}
export { invalidate as invalidateCredentials };
export function accountSource() {
  return source;
}
export async function credential() {
  if (source === "signedOut") return "";
  if (cached && cached.expires > Date.now()) return cached.token;
  const previous = source;
  const token =
    source === "githubCLI"
      ? await gh(["auth", "token", "--hostname", "github.com"])
      : await run("/usr/bin/security", ["find-generic-password", "-s", service, "-a", user, "-w"], {
          timeoutMs: 20000,
        }).then((r) => (r.code === 0 ? r.stdout.trim() : ""));
  if (previous !== source) return "";
  if (token) cached = { token, expires: Date.now() + 300000 };
  return token;
}
async function selectSource(next: Source) {
  await Storage.setItem("credentialSource", next);
  source = next;
  invalidate();
}
export async function initializeCredentials(old?: unknown) {
  const saved = await Storage.getItem("credentialSource");
  source =
    saved === "signedOut"
      ? "signedOut"
      : saved === "githubCLI" || (!saved && old === "githubCLI")
        ? "githubCLI"
        : "keychain";
  return source === "githubCLI" || !!(await credential());
}
export async function useCLI() {
  if (!(await gh(["auth", "token", "--hostname", "github.com"]))) throw Error("Run gh auth login first.");
  await selectSource("githubCLI");
}
export async function saveToken(value: string) {
  const token = value.trim();
  if (!/^[A-Za-z0-9_+=./-]+$/.test(token)) throw Error("Enter a valid GitHub token.");
  // The interactive command accepts stdin. The secret never appears in argv, storage, or logs.
  const child = spawn("/usr/bin/security", ["-i"], { stdin: "pipe", timeoutMs: 30000 });
  const finished = new Promise<void>((resolve, reject) =>
    child.on("exit", (r) => (r.code === 0 ? resolve() : reject(Error("Keychain declined the update.")))),
  );
  child.write("add-generic-password -U -s " + service + " -a " + user + " -w " + token + "\n");
  child.end();
  await finished;
  const read = await run("/usr/bin/security", ["find-generic-password", "-s", service, "-a", user, "-w"]);
  if (read.code !== 0 || read.stdout.trim() !== token)
    throw Error("The token could not be saved in Keychain.");
  await selectSource("keychain");
}
export async function signOut() {
  if (source === "keychain") {
    const r = await run("/usr/bin/security", ["delete-generic-password", "-s", service, "-a", user]);
    if (r.code !== 0 && r.code !== 44) throw Error("Keychain declined sign-out.");
  }
  await selectSource("signedOut");
}
const clientID = "Ov23liBIfzKlrQskIuWA";
async function oauth<T>(path: string, body: Record<string, string>): Promise<T> {
  const r = await fetch("https://github.com/login/" + path, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body).toString(),
  });
  if (!r.ok) throw Error("GitHub authorization failed (" + r.status + ").");
  return (await r.json()) as T;
}
export async function deviceCode() {
  const code = await oauth<{
    device_code: string;
    user_code: string;
    verification_uri: string;
    expires_in: number;
    interval: number;
  }>("device/code", { client_id: clientID, scope: "repo notifications read:org" });
  await Clipboard.writeText(code.user_code);
  await openUrl(code.verification_uri);
  return code;
}
export async function pollDevice(code: Awaited<ReturnType<typeof deviceCode>>, valid: () => boolean) {
  const end = Date.now() + code.expires_in * 1000;
  let delay = Math.max(1, code.interval);
  while (valid() && Date.now() < end) {
    await new Promise((r) => setTimeout(r, delay * 1000));
    if (!valid()) return;
    const r = await oauth<{
      access_token?: string;
      error?: string;
      error_description?: string;
      interval?: number;
    }>("oauth/access_token", {
      client_id: clientID,
      device_code: code.device_code,
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
    if (!valid()) return;
    if (r.access_token) {
      await saveToken(r.access_token);
      return;
    }
    if (r.error === "slow_down") delay = r.interval || delay + 5;
    else if (r.error !== "authorization_pending")
      throw Error(r.error_description || r.error || "Authorization failed.");
  }
  if (valid()) throw Error("The GitHub authorization code expired.");
}
export async function fonts() {
  const result = await run("/usr/bin/atsutil", ["fonts", "-list"]);
  return Array.from(
    new Set(
      result.stdout
        .split(/\r?\n/)
        .map((s) => s.trim())
        .filter((s) => s && !s.startsWith("===") && !s.endsWith(":") && !s.includes("usage:")),
    ),
  ).sort();
}

// 'defaults export' emits Apple's XML property list. Dates in legacy snoozes are preserved as milliseconds.
export function readPlist(xml: string): Record<string, unknown> {
  const tokens =
    xml.match(/<\/?(?:dict|array|key|string|integer|real|true|false|date|data)\s*\/?>|[^<>]+/g) ?? [];
  let at = tokens.findIndex((v) => v === "<dict>");
  if (at < 0) return {};
  const decode = (v: string) =>
    v.replace(
      /&(amp|lt|gt|apos|quot);/g,
      (_, k: string) => ({ amp: "&", lt: "<", gt: ">", apos: "'", quot: '"' })[k] || "",
    );
  const skip = () => {
    while (at < tokens.length && !tokens[at].trim()) at++;
  };
  function read(): unknown {
    skip();
    const tag = tokens[at++];
    if (!tag) throw Error("Incomplete preference file.");
    if (tag === "<dict>") {
      const out: Record<string, unknown> = Object.create(null);
      skip();
      while (at < tokens.length && tokens[at] !== "</dict>") {
        const k = String(read());
        out[k] = read();
        skip();
      }
      at++;
      return out;
    }
    if (tag === "<array>") {
      const list: unknown[] = [];
      skip();
      while (at < tokens.length && tokens[at] !== "</array>") {
        list.push(read());
        skip();
      }
      at++;
      return list;
    }
    if (/<true\s*\/>/.test(tag)) return true;
    if (/<false\s*\/>/.test(tag)) return false;
    if (tag === "<array/>") return [];
    if (tag === "<dict/>") return {};
    if (tag.endsWith("/>")) return "";
    const end = tag.replace("<", "</");
    let value = "";
    while (at < tokens.length && tokens[at] !== end) value += tokens[at++];
    at++;
    if (tag === "<date>") return Date.parse(value);
    if (tag === "<integer>" || tag === "<real>") return Number(value);
    return decode(value);
  }
  return read() as Record<string, unknown>;
}
export async function preferences() {
  const raw = await Storage.getItem("preferences");
  if (raw) return { prefs: { ...defaults, ...JSON.parse(raw) } as Preferences, source: undefined };
  const old = await run("/usr/bin/defaults", ["export", service, "-"])
    .then((r) => (r.code === 0 ? readPlist(r.stdout) : {}))
    .catch(() => ({}) as Record<string, unknown>);
  const migrated = {
    ...defaults,
    ...Object.fromEntries(Object.entries(old).filter(([key]) => Object.hasOwn(defaults, key))),
  } as Preferences;
  if (old.tokenSource === "githubCLI") await Storage.setItem("credentialSource", "githubCLI");
  await Storage.setItem("preferences", JSON.stringify(migrated));
  return { prefs: migrated, source: old.tokenSource };
}
