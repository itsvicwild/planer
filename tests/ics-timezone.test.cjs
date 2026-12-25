const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const importerSource = fs.readFileSync("ics-import.js", "utf8");
const html = fs.readFileSync("index.html", "utf8");

let nextId = 0;
const importerContext = {
  Date, Intl, Map, Set, Number, String, Object, Array, Math, Error, console,
  document: {
    getElementById() { return null; },
    createElement() { return {}; },
    head: { appendChild() {} },
    addEventListener() {},
  },
  window: {},
  sanitizeEvent(event) { return event; },
  nid() { nextId += 1; return "ics-test-" + nextId; },
  pd(value) { const [y, m, d] = value.split("-").map(Number); return new Date(y, m - 1, d); },
  ds(date) { return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0"); },
};
const importerClose = importerSource.lastIndexOf("})();");
assert.ok(importerClose >= 0, "The importer IIFE is found");
const instrumentedImporter = importerSource.slice(0, importerClose) +
  "globalThis.__parseICalendar = parseICalendar;\\n})();" + importerSource.slice(importerClose + 5);
vm.runInNewContext(instrumentedImporter, importerContext);

const imported = importerContext.__parseICalendar([
  "BEGIN:VCALENDAR",
  "VERSION:2.0",
  "BEGIN:VEVENT",
  "UID:helsinki-event",
  "DTSTART;TZID=Europe/Helsinki:20270115T150000",
  "DTEND:20270115T140000Z",
  "SUMMARY:Helsinki meeting",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:utc-event",
  "DTSTART:20270115T130000Z",
  "DTEND:20270115T140000Z",
  "SUMMARY:UTC meeting",
  "END:VEVENT",
  "BEGIN:VEVENT",
  "UID:floating-event",
  "DTSTART:20270115T150000",
  "DTEND:20270115T160000",
  "SUMMARY:Floating meeting",
  "END:VEVENT",
  "END:VCALENDAR",
].join("\r\n"));

assert.equal(imported.events.length, 3, "All timezone import examples are parsed");
const helsinki = imported.events.find(event => event.icsUid === "helsinki-event");
const utc = imported.events.find(event => event.icsUid === "utc-event");
const floating = imported.events.find(event => event.icsUid === "floating-event");
assert.ok(helsinki && utc && floating, "Each imported event can be found by UID");
assert.equal(helsinki.timeZone, "Europe/Helsinki", "TZID is preserved on import");
assert.equal(helsinki.a, "15:00", "TZID start wall time is preserved");
assert.equal(helsinki.z, "16:00", "UTC end is converted into the start timezone");
assert.equal(utc.timeZone, "UTC", "A Z-suffixed event is imported as UTC");
assert.equal(utc.a, "13:00", "UTC start time stays UTC");
assert.equal(utc.z, "14:00", "UTC end time stays UTC");
assert.equal(floating.timeZone, "Asia/Yekaterinburg", "A floating date-time uses the device timezone");

const exportStart = html.indexOf("function ics(){");
const exportEnd = html.indexOf("\n// Stable Supabase auth.users ID", exportStart);
assert.ok(exportStart >= 0 && exportEnd > exportStart, "The iCalendar export function is found");
const exportContext = {
  Date, TextEncoder, String, Array, Set, Math,
  E: [
    { id: "single", t: "Single-day meeting", date: "2027-01-15", endDate: "2027-01-15", a: "15:00", z: "16:00", timeZone: "Europe/Helsinki", allDay: false, rec: "none", ex: [] },
    { id: "multi", t: "Multi-day meeting", date: "2027-01-15", endDate: "2027-01-16", a: "22:30", z: "00:30", timeZone: "Asia/Yekaterinburg", allDay: false, rec: "none", ex: [] },
    { id: "all-day", t: "All-day event", date: "2027-01-15", endDate: "2027-01-15", allDay: true, timeZone: "UTC", rec: "none", ex: [] },
  ],
  HD: [],
  T: [],
  validISODate(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      Number.isFinite(new Date(value + "T00:00:00Z").getTime());
  },
  pd(value) { const [y, m, d] = value.split("-").map(Number); return new Date(y, m - 1, d); },
  ds(date) { return date.getFullYear() + "-" + String(date.getMonth() + 1).padStart(2, "0") + "-" + String(date.getDate()).padStart(2, "0"); },
  addD(date, amount) { return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount); },
  normalizeEventTimeZone(value) { return value || "UTC"; },
};
vm.runInNewContext(html.slice(exportStart, exportEnd) + "\nglobalThis.__exportICalendar = ics;", exportContext);
const exported = exportContext.__exportICalendar();
assert.ok(exported.includes("DTSTART;TZID=Europe/Helsinki:20270115T150000"), "Single-day timed event start exports with its IANA timezone");
assert.ok(exported.includes("DTEND;TZID=Europe/Helsinki:20270115T160000"), "Single-day timed event end exports with the event date and local time");
assert.ok(exported.includes("DTEND;TZID=Asia/Yekaterinburg:20270116T003000"), "Multi-day timed event exports its separate end date");
assert.ok(exported.includes("DTEND;VALUE=DATE:20270116"), "All-day event keeps the exclusive end date");
console.log("iCalendar timezone import/export tests passed.");