// scripts/release/launcher.mjs
import { spawn, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs2 from "node:fs";
import net from "node:net";
import os from "node:os";
import path2 from "node:path";
import { createInterface } from "node:readline/promises";
import { Readable, Writable } from "node:stream";
import { pipeline as pipeline2 } from "node:stream/promises";

// src/lib/auth/seal.ts
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
var PURPOSE = "lumo-session-v1";
var IV_BYTES = 12;
function keyFrom(secret) {
  return createHash("sha256").update(`${PURPOSE}:${secret}`).digest();
}
function seal(value, secret) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", keyFrom(secret), iv);
  cipher.setAAD(Buffer.from(PURPOSE));
  const body = Buffer.concat([cipher.update(JSON.stringify(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

// src/lib/auth/session.ts
var SESSION_COOKIE = "lumo_session";
function sealSession(session, secret) {
  return seal(session, secret);
}

// scripts/release/archive.mjs
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { pipeline } from "node:stream/promises";
var MAGIC = Buffer.from("LUMOPACK2\n");
var EXECUTABLE = 1;
function safeTarget(root, name) {
  const target = path.resolve(root, name);
  const inside = path.relative(root, target);
  if (!inside || inside.startsWith("..") || path.isAbsolute(inside)) throw new Error(`The download holds a path outside its folder: ${name}`);
  return target;
}
async function unpack(file, root, onProgress = () => {
}) {
  let head = Buffer.alloc(0);
  let parts = [];
  let state = "magic";
  let nameLength = 0;
  let name = "";
  let flags = 0;
  let need = 0;
  let written = 0;
  const made = /* @__PURE__ */ new Set();
  function write(data) {
    const target = safeTarget(root, name);
    const dir = path.dirname(target);
    if (!made.has(dir)) {
      fs.mkdirSync(dir, { recursive: true });
      made.add(dir);
    }
    fs.writeFileSync(target, data, flags & EXECUTABLE ? { mode: 493 } : void 0);
    written++;
    if (written % 2e3 === 0) onProgress(written);
  }
  await pipeline(fs.createReadStream(file), zlib.createGunzip(), async (source) => {
    for await (const chunk of source) {
      let offset = 0;
      const fill = (n) => {
        const count = Math.min(n - head.length, chunk.length - offset);
        if (count > 0) {
          head = Buffer.concat([head, chunk.subarray(offset, offset + count)]);
          offset += count;
        }
        return head.length === n;
      };
      while (offset < chunk.length) {
        if (state === "data") {
          const count = Math.min(need, chunk.length - offset);
          parts.push(chunk.subarray(offset, offset + count));
          need -= count;
          offset += count;
          if (need === 0) {
            write(Buffer.concat(parts));
            parts = [];
            state = "length";
          }
        } else if (state === "magic") {
          if (!fill(MAGIC.length)) break;
          if (!head.equals(MAGIC)) throw new Error("That download isn't a Lumo pack.");
          head = Buffer.alloc(0);
          state = "length";
        } else if (state === "length") {
          if (!fill(2)) break;
          nameLength = head.readUInt16BE(0);
          head = Buffer.alloc(0);
          state = nameLength === 0 ? "end" : "name";
        } else if (state === "name") {
          if (!fill(nameLength + 1 + 4)) break;
          name = head.subarray(0, nameLength).toString("utf8");
          flags = head.readUInt8(nameLength);
          need = head.readUInt32BE(nameLength + 1);
          head = Buffer.alloc(0);
          if (need === 0) write(Buffer.alloc(0));
          state = need === 0 ? "length" : "data";
        } else {
          throw new Error("The download has more after its end.");
        }
      }
    }
  });
  if (state !== "end") throw new Error("The download was cut short. Try again.");
  onProgress(written);
  return written;
}

// scripts/release/Lumo.cmd
var Lumo_default = `@echo off\r
rem Lumo: double-click to open Lumo on this computer.\r
rem Downloads the newest launcher from the Lumo Guide's site and runs it with Node.js.\r
setlocal\r
title Lumo\r
set "LUMO_HOME=%LOCALAPPDATA%\\Lumo"\r
if not exist "%LUMO_HOME%" mkdir "%LUMO_HOME%"\r
\r
where node >nul 2>nul\r
if errorlevel 1 (\r
  echo Lumo needs Node.js. Request it in ServiceNow, from your Okta dashboard, choosing Windows. Then open Lumo again.\r
  echo.\r
  pause\r
  exit /b 1\r
)\r
\r
rem The newest launcher; the last one downloaded if the site can't be reached\r
curl.exe -fsSL --max-time 30 -o "%LUMO_HOME%\\lumo.mjs.download" "https://omf-lumo.github.io/lumo/lumo.mjs"\r
if not errorlevel 1 move /y "%LUMO_HOME%\\lumo.mjs.download" "%LUMO_HOME%\\lumo.mjs" >nul\r
if exist "%LUMO_HOME%\\lumo.mjs.download" del "%LUMO_HOME%\\lumo.mjs.download"\r
if not exist "%LUMO_HOME%\\lumo.mjs" (\r
  echo Lumo couldn't download its launcher. Check your connection, then open Lumo again.\r
  echo.\r
  pause\r
  exit /b 1\r
)\r
\r
rem Trust the certificates Windows trusts, as OneMain's network needs, where this Node can\r
set "LUMO_FLAGS="\r
node --use-system-ca -e "" >nul 2>nul && set "LUMO_FLAGS=--use-system-ca"\r
if defined HTTPS_PROXY node --use-env-proxy -e "" >nul 2>nul && set "LUMO_FLAGS=%LUMO_FLAGS% --use-env-proxy"\r
\r
node %LUMO_FLAGS% "%LUMO_HOME%\\lumo.mjs" %*\r
if errorlevel 1 (\r
  echo.\r
  pause\r
)\r
`;

// scripts/release/Lumo.command
var Lumo_default2 = `#!/bin/bash
# Lumo: double-click to open Lumo on this Mac. It opens in Terminal.
# Downloads the newest launcher from the Lumo Guide's site and runs it with Node.js.
export LUMO_HOME="$HOME/Library/Application Support/Lumo"
mkdir -p "$LUMO_HOME"
printf '\\033]0;Lumo\\007'

finish() {
  echo
  read -r -p "Press Return to close this window. "
  exit 1
}

# Opened from the desktop, Terminal may not have the PATH a login gives
NODE="$(command -v node)"
for candidate in /usr/local/bin/node /opt/homebrew/bin/node; do
  if [ -z "$NODE" ] && [ -x "$candidate" ]; then NODE="$candidate"; fi
done
if [ -z "$NODE" ]; then
  echo "Lumo needs Node.js. Request it in ServiceNow, from your Okta dashboard, choosing Mac. Then open Lumo again."
  finish
fi

# The newest launcher; the last one downloaded if the site can't be reached
if curl -fsSL --max-time 30 -o "$LUMO_HOME/lumo.mjs.download" "https://omf-lumo.github.io/lumo/lumo.mjs"; then
  mv -f "$LUMO_HOME/lumo.mjs.download" "$LUMO_HOME/lumo.mjs"
else
  rm -f "$LUMO_HOME/lumo.mjs.download"
fi
if [ ! -f "$LUMO_HOME/lumo.mjs" ]; then
  echo "Lumo couldn't download its launcher. Check your connection, then open Lumo again."
  finish
fi

# Trust the certificates the Mac trusts, as OneMain's network needs, where this Node can
FLAGS=""
"$NODE" --use-system-ca -e "" >/dev/null 2>&1 && FLAGS="--use-system-ca"
if [ -n "$HTTPS_PROXY$https_proxy" ]; then
  "$NODE" --use-env-proxy -e "" >/dev/null 2>&1 && FLAGS="$FLAGS --use-env-proxy"
fi

# shellcheck disable=SC2086
"$NODE" $FLAGS "$LUMO_HOME/lumo.mjs" "$@" || finish
`;

// scripts/release/launcher.mjs
var ORG = "omf-lumo";
var RELEASES = `${ORG}/launcher-design-system`;
var API = "https://api.github.com";
var FIRST_PORT = 3300;
var PLATFORM = `${process.platform}-${process.arch}`;
var PLATFORM_NAMES = { "win32-x64": "Windows", "darwin-arm64": "a Mac with Apple silicon", "darwin-x64": "a Mac with an Intel chip" };
var MAC = process.platform === "darwin";
var HOME = process.env.LUMO_HOME || (MAC ? path2.join(os.homedir(), "Library", "Application Support", "Lumo") : path2.join(process.env.LOCALAPPDATA || path2.join(os.homedir(), "AppData", "Local"), "Lumo"));
var CONFIG = path2.join(HOME, "config.json");
var KEY_HELP = "https://omf-lumo.github.io/guide";
var args = process.argv.slice(2);
var option = (name) => {
  const at = args.indexOf(name);
  return at === -1 ? null : args[at + 1] ?? "";
};
var say = (text = "") => console.log(text);
var Stop = class extends Error {
};
function readConfig() {
  try {
    return JSON.parse(fs2.readFileSync(CONFIG, "utf8"));
  } catch {
    return {};
  }
}
function writeConfig(config) {
  fs2.mkdirSync(HOME, { recursive: true });
  fs2.writeFileSync(CONFIG, `${JSON.stringify(config, null, 2)}
`);
}
var headers = (key) => ({
  Authorization: `Bearer ${key}`,
  Accept: "application/vnd.github+json",
  "X-GitHub-Api-Version": "2022-11-28",
  "User-Agent": "lumo-launcher"
});
async function github(key, route) {
  let res;
  try {
    res = await fetch(`${API}${route}`, { headers: headers(key), signal: AbortSignal.timeout(2e4) });
  } catch (err) {
    return { status: 0, error: err };
  }
  return { status: res.status, body: res.ok ? await res.json() : null };
}
async function download(key, asset, target, label) {
  const first = await fetch(asset.url, { headers: { ...headers(key), Accept: "application/octet-stream" }, redirect: "manual", signal: AbortSignal.timeout(3e4) });
  const res = first.status >= 300 && first.status < 400 ? await fetch(first.headers.get("location"), { headers: { "User-Agent": "lumo-launcher" } }) : first;
  if (!res.ok || !res.body) throw new Stop(`GitHub didn't send ${label} (${res.status}). Open Lumo again to retry.`);
  const total = Number(res.headers.get("content-length")) || asset.size || 0;
  let done = 0;
  let shown = 0;
  const progress = new TransformStream({
    transform(chunk, controller) {
      done += chunk.length;
      if (done - shown > 8e6 || done === total) {
        shown = done;
        process.stdout.write(`\r  ${label}: ${(done / 1e6).toFixed(0)} of ${(total / 1e6).toFixed(0)} MB   `);
      }
      controller.enqueue(chunk);
    }
  });
  fs2.mkdirSync(path2.dirname(target), { recursive: true });
  const partial = `${target}.part`;
  await pipeline2(Readable.fromWeb(res.body.pipeThrough(progress)), fs2.createWriteStream(partial));
  process.stdout.write("\n");
  fs2.renameSync(partial, target);
}
async function askHidden(prompt) {
  process.stdout.write(prompt);
  const nowhere = new Writable({ write: (_chunk, _encoding, done) => done() });
  const ask = createInterface({ input: process.stdin, output: nowhere, terminal: true });
  ask.on("SIGINT", () => {
    process.stdout.write("\n");
    process.exit(130);
  });
  const answer = await ask.question("");
  ask.close();
  process.stdout.write(answer.trim() ? "(key received)\n" : "\n");
  return answer.trim();
}
async function keyProblem(key) {
  if (!key.startsWith("github_pat_")) return "That isn't a fine-grained GitHub key: they start with github_pat_.";
  const user = await github(key, "/user");
  if (user.status === 0) return "GitHub couldn't be reached. Check your connection.";
  if (user.status === 401) return "GitHub refused that key. Check it was copied whole, or make a new one.";
  const repo = await github(key, `/repos/${RELEASES}`);
  if (repo.status === 404 || repo.status === 403) return `That key can't reach Lumo's downloads. Make it for ${ORG}, with All repositories, as the Lumo Guide shows.`;
  if (repo.status !== 200) return `GitHub said ${repo.status}. Try again in a minute.`;
  return null;
}
async function ensureKey(config) {
  if (config.key && !args.includes("--new-key")) return config.key;
  say("Lumo needs your GitHub key: the one you sign in to Lumo with.");
  say(`How to make one: ${KEY_HELP}`);
  for (; ; ) {
    const key = await askHidden("Paste your key (it won't show), then press Enter: ");
    if (!key) throw new Stop("No key given.");
    const problem = await keyProblem(key);
    if (!problem) {
      config.key = key;
      writeConfig(config);
      say("Key saved on this computer.");
      return key;
    }
    say(problem);
  }
}
var versionDir = (short) => path2.join(HOME, "versions", short);
var modulesDir = (hash) => path2.join(HOME, "modules", hash);
function installed(config) {
  const current = config.current;
  return current && fs2.existsSync(path2.join(versionDir(current.short), "App", ".next", "BUILD_ID")) ? current : null;
}
async function newest(config) {
  const from = option("--from");
  if (from !== null) {
    const dir = path2.resolve(from);
    const manifest2 = JSON.parse(fs2.readFileSync(path2.join(dir, `lumo-${PLATFORM}.json`), "utf8"));
    return { manifest: manifest2, fetchFile: async (name, target) => fs2.copyFileSync(path2.join(dir, name), target) };
  }
  const key = await ensureKey(config);
  const listed = await github(key, `/repos/${RELEASES}/releases?per_page=30`);
  if (listed.status === 0) return null;
  if (listed.status === 401) {
    say("GitHub no longer accepts your key (it may have expired).");
    delete config.key;
    writeConfig(config);
    return newest(config);
  }
  if (listed.status !== 200) throw new Stop(`GitHub said ${listed.status} when asked for the newest Lumo.`);
  const assetOf = async (release, name) => {
    const asset = release.assets.find((a) => a.name === name);
    if (!asset) throw new Stop(`The newest Lumo is missing ${name}. Try again in a few minutes.`);
    return asset;
  };
  const manifestName = `lumo-${PLATFORM}.json`;
  const latest = {
    body: listed.body.filter((r) => !r.draft && !r.prerelease && r.tag_name.startsWith("lumo-") && !r.tag_name.startsWith("lumo-modules-")).sort((a, b) => (b.published_at ?? b.created_at).localeCompare(a.published_at ?? a.created_at)).find((r) => r.assets.some((a) => a.name === manifestName))
  };
  if (!latest.body) {
    throw new Stop(`Lumo isn't built for ${PLATFORM_NAMES[PLATFORM] ?? `this kind of computer (${PLATFORM})`} yet. Ask a Super Admin.`);
  }
  const manifestFile = path2.join(HOME, "downloads", manifestName);
  await download(key, await assetOf(latest.body, manifestName), manifestFile, "Checking for a new Lumo");
  const manifest = JSON.parse(fs2.readFileSync(manifestFile, "utf8"));
  return {
    manifest,
    fetchFile: async (name, target, label) => {
      let release = latest.body;
      if (name === manifest.modules.file) {
        const tagged = await github(key, `/repos/${RELEASES}/releases/tags/lumo-modules-${manifest.modules.hash}`);
        if (tagged.status !== 200) throw new Stop(`GitHub said ${tagged.status} when asked for Lumo's packages.`);
        release = tagged.body;
      }
      await download(key, await assetOf(release, name), target, label);
    }
  };
}
function junction(target, link) {
  fs2.rmSync(link, { recursive: true, force: true });
  fs2.symlinkSync(target, link, "junction");
}
async function install({ manifest, fetchFile }) {
  const downloads = path2.join(HOME, "downloads");
  fs2.mkdirSync(downloads, { recursive: true });
  const { hash, file: modulesFile } = manifest.modules;
  if (!fs2.existsSync(path2.join(modulesDir(hash), "node_modules"))) {
    say("Downloading Lumo's packages. This is the big one, and only happens when they change.");
    const file2 = path2.join(downloads, modulesFile);
    await fetchFile(modulesFile, file2, "Packages");
    const partial2 = `${modulesDir(hash)}.part`;
    fs2.rmSync(partial2, { recursive: true, force: true });
    await unpack(file2, partial2, (n) => process.stdout.write(`\r  Unpacking: ${n} files   `));
    process.stdout.write("\n");
    fs2.rmSync(modulesDir(hash), { recursive: true, force: true });
    fs2.renameSync(partial2, modulesDir(hash));
    fs2.rmSync(file2, { force: true });
  }
  say(`Downloading Lumo ${manifest.short.slice(0, 7)}.`);
  const file = path2.join(downloads, manifest.app);
  await fetchFile(manifest.app, file, "Lumo");
  const dir = versionDir(manifest.short);
  const partial = `${dir}.part`;
  fs2.rmSync(partial, { recursive: true, force: true });
  await unpack(file, partial, (n) => process.stdout.write(`\r  Unpacking: ${n} files   `));
  process.stdout.write("\n");
  const modules = path2.join(modulesDir(hash), "node_modules");
  junction(modules, path2.join(partial, "App", "node_modules"));
  junction(modules, path2.join(partial, "Singularity", "node_modules"));
  for (const link of manifest.links ?? []) {
    const at = path2.join(partial, "App", ...link.at.split("/"));
    fs2.mkdirSync(path2.dirname(at), { recursive: true });
    junction(path2.join(modules, ...link.to.split("/")), at);
  }
  fs2.rmSync(dir, { recursive: true, force: true });
  fs2.renameSync(partial, dir);
  fs2.rmSync(file, { force: true });
  return { version: manifest.version, short: manifest.short, modules: hash };
}
function tidy(config) {
  const keep = [config.current, config.previous].filter(Boolean);
  for (const [folder, wanted] of [
    ["versions", keep.map((v) => v.short)],
    ["modules", keep.map((v) => v.modules)]
  ]) {
    const root = path2.join(HOME, folder);
    for (const name of fs2.existsSync(root) ? fs2.readdirSync(root) : []) {
      if (wanted.includes(name)) continue;
      try {
        fs2.rmSync(path2.join(root, name), { recursive: true, force: true });
      } catch {
      }
    }
  }
}
async function update(config) {
  const have = installed(config);
  let found;
  try {
    found = await newest(config);
  } catch (err) {
    if (err instanceof Stop || !have) throw err;
    found = null;
  }
  if (!found) {
    if (!have) throw new Stop("GitHub couldn't be reached, so Lumo couldn't be downloaded. Check your connection, then open Lumo again.");
    say("GitHub couldn't be reached, so Lumo didn't check for an update.");
    return have;
  }
  const { manifest } = found;
  if (manifest.platform !== PLATFORM) throw new Stop(`This Lumo is built for ${manifest.platform}, and this computer is ${PLATFORM}.`);
  if (have && have.version === manifest.version) return have;
  const next = await install(found);
  config.previous = have && have.short !== next.short ? have : config.previous;
  config.current = next;
  writeConfig(config);
  tidy(config);
  say(have ? "Lumo is up to date." : "Lumo is installed.");
  return next;
}
function desktopFolder() {
  if (process.env.LUMO_DESKTOP) return process.env.LUMO_DESKTOP;
  if (MAC) return path2.join(os.homedir(), "Desktop");
  const reg = spawnSync("reg", ["query", "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders", "/v", "Desktop"], { encoding: "utf8" });
  const match = /Desktop\s+REG_(?:EXPAND_)?SZ\s+(.+)/i.exec(reg.stdout ?? "");
  const raw = match ? match[1].trim() : path2.join(os.homedir(), "Desktop");
  return raw.replace(/%([^%]+)%/g, (_, name) => process.env[name] ?? `%${name}%`);
}
function placeShortcut(config, current) {
  if (MAC) placeMacShortcut(config, current);
  else if (process.platform === "win32") placeWindowsShortcut(config, current);
}
var wantShortcut = (config) => !(args.includes("--no-shortcut") || config.shortcut && !args.includes("--shortcut"));
function placeIcon(current, ext) {
  const from = path2.join(versionDir(current.short), "App", "public", "images", `lumo-icon.${ext}`);
  if (!fs2.existsSync(from)) return null;
  const bytes = fs2.readFileSync(from);
  const hash = crypto.createHash("sha256").update(bytes).digest("hex").slice(0, 8);
  const icon = path2.join(HOME, `lumo-icon-${hash}.${ext}`);
  if (!fs2.existsSync(icon)) fs2.writeFileSync(icon, bytes);
  for (const name of fs2.readdirSync(HOME)) {
    if (/^lumo(-icon-[0-9a-f]{8})?\.(ico|png)$/.test(name) && path2.join(HOME, name) !== icon) fs2.rmSync(path2.join(HOME, name), { force: true });
  }
  return { icon, hash };
}
function placeMacShortcut(config, current) {
  const command = path2.join(HOME, "Lumo.command");
  fs2.writeFileSync(command, Lumo_default2.replace(/\r\n/g, "\n"), { mode: 493 });
  fs2.chmodSync(command, 493);
  const onDesktop = path2.join(desktopFolder(), "Lumo.command");
  const placed = placeIcon(current, "png");
  if (!wantShortcut(config)) {
    if (placed && config.icon !== placed.hash && fs2.existsSync(onDesktop) && setMacIcon(onDesktop, placed.icon)) {
      config.icon = placed.hash;
      writeConfig(config);
    }
    return;
  }
  try {
    fs2.writeFileSync(onDesktop, `#!/bin/bash
exec "${command}" "$@"
`, { mode: 493 });
    fs2.chmodSync(onDesktop, 493);
    if (placed && setMacIcon(onDesktop, placed.icon)) config.icon = placed.hash;
    say("Put Lumo on your desktop: double-click it to open Lumo from now on.");
  } catch {
    say(`Open Lumo from now on with ${command}.`);
  }
  config.shortcut = true;
  writeConfig(config);
}
function setMacIcon(file, png) {
  const script = 'ObjC.import("AppKit"); const env = $.NSProcessInfo.processInfo.environment; const image = $.NSImage.alloc.initWithContentsOfFile(env.objectForKey("LUMO_ICON")); image.isNil() ? false : $.NSWorkspace.sharedWorkspace.setIconForFileOptions(image, env.objectForKey("LUMO_FILE"), 0)';
  const done = spawnSync("osascript", ["-l", "JavaScript", "-e", script], { env: { ...process.env, LUMO_ICON: png, LUMO_FILE: file }, encoding: "utf8" });
  return done.status === 0 && done.stdout.trim() === "true";
}
function saveWindowsShortcut(link, target, icon) {
  const script = "$s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:LUMO_LINK); $s.TargetPath = $env:LUMO_TARGET; $s.WorkingDirectory = $env:LUMO_DIR; if ($env:LUMO_ICON) { $s.IconLocation = $env:LUMO_ICON }; $s.Description = 'Open Lumo'; $s.Save()";
  const made = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
    env: { ...process.env, LUMO_LINK: link, LUMO_TARGET: target, LUMO_DIR: HOME, LUMO_ICON: icon ?? "" },
    encoding: "utf8"
  });
  return made.status === 0 && fs2.existsSync(link);
}
function placeWindowsShortcut(config, current) {
  const cmd = path2.join(HOME, "Lumo.cmd");
  fs2.writeFileSync(cmd, Lumo_default.replace(/\r?\n/g, "\r\n"));
  const placed = placeIcon(current, "ico");
  const desktop = desktopFolder();
  const link = path2.join(desktop, "Lumo.lnk");
  if (!wantShortcut(config)) {
    if (placed && config.icon !== placed.hash && fs2.existsSync(link) && saveWindowsShortcut(link, cmd, placed.icon)) {
      config.icon = placed.hash;
      writeConfig(config);
    }
    return;
  }
  if (saveWindowsShortcut(link, cmd, placed?.icon)) {
    if (placed) config.icon = placed.hash;
    say("Put a Lumo shortcut on your desktop: open Lumo from it from now on.");
  } else {
    try {
      fs2.writeFileSync(path2.join(desktop, "Lumo.cmd"), `@call "${cmd}" %*\r
`);
      say("Put Lumo on your desktop: open Lumo from it from now on.");
    } catch {
      say(`Open Lumo from now on with ${cmd}.`);
    }
  }
  config.shortcut = true;
  writeConfig(config);
}
function portFree(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once("error", () => resolve(false));
    probe.listen(port, "127.0.0.1", () => probe.close(() => resolve(true)));
  });
}
async function answering(url, ms) {
  try {
    const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(ms) });
    return res.status > 0;
  } catch {
    return false;
  }
}
function openBrowser(url) {
  if (args.includes("--no-browser")) return;
  if (process.platform === "win32") spawn("explorer.exe", [url], { detached: true, stdio: "ignore" }).unref();
  else spawn(process.platform === "darwin" ? "open" : "xdg-open", [url], { detached: true, stdio: "ignore" }).unref();
}
async function start(config, current) {
  const running = config.running;
  if (running && await answering(`http://127.0.0.1:${running.port}/sign-in`, 1500)) {
    say("Lumo is already running.");
    openBrowser(`http://127.0.0.1:${running.port}/`);
    return;
  }
  let port = FIRST_PORT;
  while (!await portFree(port)) port++;
  const app = path2.join(versionDir(current.short), "App");
  const next = path2.join(app, "node_modules", "next", "dist", "bin", "next");
  const flags = process.execArgv.filter((flag) => flag === "--use-system-ca" || flag === "--use-env-proxy");
  const log = fs2.openSync(path2.join(HOME, "lumo.log"), "w");
  const server = spawn(process.execPath, [...flags, next, "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: app,
    env: { ...process.env, NODE_ENV: "production", LUMO_SESSION_SECRET: config.sessionSecret, LUMO_LOCAL_CLONES: "off", NEXT_TELEMETRY_DISABLED: "1" },
    stdio: ["ignore", log, log]
  });
  config.running = { port, pid: server.pid };
  writeConfig(config);
  const url = `http://127.0.0.1:${port}/`;
  say("Starting Lumo\u2026");
  const started = Date.now();
  let exited = null;
  server.once("exit", (code) => exited = code ?? 1);
  while (!await answering(`${url}sign-in`, 2e3)) {
    if (exited !== null) throw new Stop(`Lumo stopped as it started. What it said is in ${path2.join(HOME, "lumo.log")}.`);
    if (Date.now() - started > 9e4) throw new Stop(`Lumo didn't start within a minute and a half. What it said is in ${path2.join(HOME, "lumo.log")}.`);
    await new Promise((r) => setTimeout(r, 500));
  }
  if (args.includes("--check")) {
    await check(server, url, app, config.sessionSecret);
    delete config.running;
    writeConfig(config);
    return;
  }
  openBrowser(url);
  say("");
  say(`Lumo is open at ${url}`);
  say("Keep this window open while you use Lumo. Close it to stop Lumo.");
  const stop = () => {
    server.kill();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  process.on("SIGHUP", stop);
  await new Promise((resolve) => server.once("exit", resolve));
  delete config.running;
  writeConfig(config);
  if (exited) say(`Lumo stopped. What it said is in ${path2.join(HOME, "lumo.log")}.`);
}
async function check(server, url, app, secret) {
  const problems = [];
  const session = { v: 2, key: `github_pat_${"0".repeat(70)}`, org: "omf-lumo", login: "lumo-check", name: "Lumo Check", role: "designer", expires: Date.now() + 6e5, remember: false };
  const signedIn = { cookie: `${SESSION_COOKIE}=${sealSession(session, secret)}` };
  for (const [page, headers2] of [["sign-in", {}], ["guide", {}], ["", signedIn], ["teams", signedIn]]) {
    const label = `/${page}${headers2 === signedIn ? ", signed in" : ""}`;
    const res = await fetch(`${url}${page}`, { headers: headers2, redirect: "manual", signal: AbortSignal.timeout(6e4) }).catch((err) => ({ status: String(err) }));
    say(`  ${label}: ${res.status}`);
    if (res.status !== 200) problems.push(`${label} answered ${res.status}`);
  }
  const esbuild = spawnSync(process.execPath, ["-e", "require('esbuild').transformSync('const a: number = 1', { loader: 'ts' })"], { cwd: app, encoding: "utf8" });
  say(`  the compiler: ${esbuild.status === 0 ? "runs" : "failed"}`);
  if (esbuild.status !== 0) problems.push(`the compiler failed: ${(esbuild.stderr || esbuild.error?.message || "").trim().slice(0, 500)}`);
  server.kill();
  await new Promise((resolve) => server.exitCode === null ? server.once("exit", resolve) : resolve());
  if (problems.length) throw new Stop(`Lumo failed its check: ${problems.join("; ")}. What it said is in ${path2.join(HOME, "lumo.log")}.`);
  say("Lumo passed its check.");
}
async function main() {
  say("Lumo");
  say("");
  const config = readConfig();
  if (!config.sessionSecret) {
    config.sessionSecret = crypto.randomBytes(32).toString("base64url");
    writeConfig(config);
  }
  const current = await update(config);
  placeShortcut(config, current);
  await start(config, current);
}
main().catch((err) => {
  say("");
  say(err instanceof Stop ? err.message : `Something went wrong: ${err instanceof Error ? err.stack ?? err.message : err}`);
  process.exit(1);
});
