"use strict";

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { execFileSync } = require("node:child_process");

const root = path.resolve(__dirname, "..");
const read = (relativePath) => fs.readFileSync(path.join(root, relativePath));
const readText = (relativePath) => read(relativePath).toString("utf8");
const sha256Base64 = (bytes) =>
  crypto.createHash("sha256").update(bytes).digest("base64");

function getAttribute(attributes, name) {
  const pattern = new RegExp(
    "(?:^|\\s)" + name + "\\s*=\\s*([\"'])(.*?)\\1",
    "i",
  );
  return attributes.match(pattern)?.[2] ?? null;
}

function checkJavaScript(filePath, label) {
  try {
    execFileSync(process.execPath, ["--check", filePath], {
      cwd: root,
      stdio: "pipe",
    });
  } catch (error) {
    const details = error.stderr?.toString("utf8") || error.message;
    throw new Error("JavaScript syntax check failed for " + label + ":\n" + details);
  }
}

const html = readText("index.html");
const serviceWorker = readText("service-worker.js");
const icsImporter = readText("ics-import.js");
const calendarMobilePolish = readText("calendar-mobile-polish.js");
const calendarWeekNumber = readText("calendar-week-number.js");
const googleCalendarSync = readText("supabase/functions/google-calendar-sync/index.ts");
const geminiParse = readText("supabase/functions/gemini-parse/index.ts");
const scriptTags = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];

assert.ok(scriptTags.length > 0, "No script tags were found in index.html");

const inlineScripts = [];
const localScripts = [];
const seenSources = new Set();

for (const match of scriptTags) {
  const attributes = match[1];
  const body = match[2];
  const src = getAttribute(attributes, "src");

  if (src === null) {
    inlineScripts.push(body);
    continue;
  }

  const url = new URL(src, "https://wild-workspace.invalid/");
  if (url.origin !== "https://wild-workspace.invalid") {
    // Remote scripts are governed by CSP and their own SRI policy.
    continue;
  }

  assert.ok(url.pathname.toLowerCase().endsWith(".js"),
    "Local script does not end in .js: " + src);

  assert.ok(!seenSources.has(src), "Duplicate local script URL: " + src);
  seenSources.add(src);

  const relativePath = decodeURIComponent(url.pathname).replace(/^\/+/, "");
  const absolutePath = path.resolve(root, relativePath);
  assert.ok(
    absolutePath.startsWith(root + path.sep),
    "Local script escapes the repository root: " + src,
  );
  assert.ok(fs.existsSync(absolutePath), "Script file does not exist: " + src);

  const integrity = getAttribute(attributes, "integrity");
  assert.ok(integrity, "Missing SRI integrity attribute on " + src);
  const integrityMatch = integrity.match(/^sha256-([A-Za-z0-9+/]+={0,2})$/);
  assert.ok(integrityMatch, "Expected one SHA-256 SRI token on " + src);

  const actualHash = sha256Base64(fs.readFileSync(absolutePath));
  assert.equal(
    integrityMatch[1],
    actualHash,
    "SRI hash does not match the file bytes for " + src,
  );

  const precachedAssets = [
    ...serviceWorker.matchAll(/asset\(\s*(["'])(.*?)\1\s*\)/g),
  ].map((asset) => asset[2]);
  assert.ok(
    precachedAssets.includes(src),
    "Local script URL is not precached by service-worker.js: " + src,
  );

  checkJavaScript(absolutePath, src);
  localScripts.push(src);
}

assert.ok(localScripts.length > 0, "No local JavaScript assets were validated");

// Guard the scoped observers and event-driven page lifecycle integration.
assert.match(html, /LOCALE_OBSERVER\.observe\(root/);
assert.doesNotMatch(html, /LOCALE_OBSERVER\.observe\(document\.body/);
assert.match(icsImporter, /observer\.observe\(settingsRoot/);
assert.doesNotMatch(icsImporter, /observer\.observe\(document\.body/);
for (const eventName of [
  "ww:calendar-before-render",
  "ww:calendar-rendered",
  "ww:tasks-before-render",
  "ww:tasks-rendered",
  "ww:page-changed",
]) {
  assert.ok(html.includes(eventName), "Missing lifecycle event: " + eventName);
}
assert.doesNotMatch(html, /window\.renderTasks\s*=\s*function/);
assert.doesNotMatch(html, /window\.go\s*=\s*function/);
assert.doesNotMatch(calendarMobilePolish, /window\.renderCal\s*=\s*function\b/);
assert.doesNotMatch(calendarMobilePolish, /window\.go\s*=\s*function\b/);
assert.doesNotMatch(calendarWeekNumber, /window\.renderCal\s*=\s*function\b/);

// Guard timezone fallbacks and preserve each event's own IANA timezone during Google sync.
assert.match(html, /const timeZone=refreshLocalTimeZone\(\);/);
assert.doesNotMatch(html, /Europe\/Amsterdam/);
assert.match(googleCalendarSync, /requestedZone \|\| \(validTimeZone\(connection\.time_zone\) \? connection\.time_zone : "UTC"\)/);
assert.doesNotMatch(googleCalendarSync, /Europe\/Amsterdam/);
assert.match(googleCalendarSync, /timeZone: validTimeZone\(value\.timeZone\) \? String\(value\.timeZone\) : fallbackTimeZone/);
assert.doesNotMatch(googleCalendarSync, /function weekdayCode\(/);
assert.match(geminiParse, /const requestedTimeZone =/);
assert.match(geminiParse, /: "UTC";/);

// The hashes in script-src must cover every inline script exactly once.
const cspTag = html.match(
  /<meta\b[^>]*\bhttp-equiv=["']Content-Security-Policy["'][^>]*>/i,
);
assert.ok(cspTag, "Content-Security-Policy meta tag was not found");
const csp = getAttribute(cspTag[0], "content");
assert.ok(csp, "Content-Security-Policy content attribute is missing");

const scriptDirective = csp
  .split(";")
  .map((part) => part.trim())
  .find((part) => /^script-src\b/i.test(part));
assert.ok(scriptDirective, "CSP script-src directive was not found");

const declaredCspHashes = [
  ...scriptDirective.matchAll(/\bsha256-([A-Za-z0-9+/]+={0,2})/g),
].map((match) => match[1]).sort();

const actualCspHashes = inlineScripts
  .map((script) => sha256Base64(Buffer.from(script, "utf8")))
  .sort();

assert.deepEqual(
  declaredCspHashes,
  actualCspHashes,
  "CSP SHA-256 hashes must match all inline scripts exactly",
);

// Validate inline JavaScript syntax without depending on a fixed script count.
const temporaryDirectory = fs.mkdtempSync(
  path.join(os.tmpdir(), "wild-workspace-inline-"),
);
try {
  inlineScripts.forEach((script, index) => {
    const temporaryFile = path.join(temporaryDirectory, "inline-" + index + ".js");
    fs.writeFileSync(temporaryFile, script, "utf8");
    checkJavaScript(temporaryFile, "index.html inline script #" + (index + 1));
  });
} finally {
  fs.rmSync(temporaryDirectory, { recursive: true, force: true });
}

checkJavaScript(path.join(root, "service-worker.js"), "service-worker.js");

console.log(
  "Validated " + localScripts.length +
  " local script assets (SRI, syntax and Service Worker precache), " +
  inlineScripts.length + " inline scripts (syntax and CSP hashes).",
);
