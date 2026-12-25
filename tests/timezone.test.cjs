const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const start = html.indexOf("const TIME_ZONE_FORMATTERS=");
const marker = "let LAST_DETECTED_TIME_ZONE=getLocalTimeZone(),LEGACY_EVENT_ZONE_MIGRATION_PENDING=false;";
const end = html.indexOf(marker, start) + marker.length;
assert.ok(start >= 0 && end > start, "Timezone helpers were not found in index.html");
const formatterStats = { created: 0, formatCalls: 0, partsCalls: 0 };
let simulatedDeviceZone = "Asia/Yekaterinburg";
const NativeDateTimeFormat = Intl.DateTimeFormat;
const trackedIntl = {
 DateTimeFormat: function(locale, options) {
  formatterStats.created++;
  const formatter = locale === undefined && options === undefined
   ? new NativeDateTimeFormat("en-US", { timeZone: simulatedDeviceZone })
   : new NativeDateTimeFormat(locale, options);
  const originalFormat = formatter.format.bind(formatter);
  const originalParts = formatter.formatToParts.bind(formatter);
  formatter.format = (...args) => { formatterStats.formatCalls++; return originalFormat(...args); };
  formatter.formatToParts = (...args) => { formatterStats.partsCalls++; return originalParts(...args); };
  return formatter;
 }
};
const context = {
 Date, Intl: trackedIntl, Math, Map, Set, Number, String,
 validISODate(value) {
  if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T00:00:00Z");
  return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
 },
 validTime(value){return typeof value==="string"&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)},
 pd(value){const [year,month,day]=value.split("-").map(Number);return new Date(year,month-1,day)},
 ds(date){return date.getFullYear()+"-"+String(date.getMonth()+1).padStart(2,"0")+"-"+String(date.getDate()).padStart(2,"0")},
 addD(date,amount){return new Date(date.getFullYear(),date.getMonth(),date.getDate()+amount)},
 eventSpanDays(event){const start=new Date(event.date+"T00:00:00Z").getTime(),end=new Date((event.endDate||event.date)+"T00:00:00Z").getTime();return Math.max(0,Math.round((end-start)/86400000))}
};
vm.runInNewContext(html.slice(start,end),context);
const winter=context.zonedDateTimeToTimestamp("2027-01-15","15:00","Europe/Helsinki");
assert.equal(context.zonedDateTimeParts(winter,"Asia/Yekaterinburg").time,"18:00","Winter Helsinki to Chelyabinsk conversion");
const summer=context.zonedDateTimeToTimestamp("2027-07-15","15:00","Europe/Helsinki");
assert.equal(context.zonedDateTimeParts(summer,"Asia/Yekaterinburg").time,"17:00","Summer Helsinki to Chelyabinsk conversion");
const event={date:"2027-01-15",endDate:"2027-01-15",a:"15:00",z:"16:00",timeZone:"Europe/Helsinki"};
const projected=context.eventTimingInLocalZone(event,event.date);
assert.equal(projected.start.time,"18:00","Event start renders in device timezone");
assert.equal(projected.end.time,"19:00","Event end renders in device timezone");
const recurringWinter=context.zonedDateTimeToTimestamp("2027-01-15","15:00","Europe/Helsinki");
const recurringSummer=context.zonedDateTimeToTimestamp("2027-07-15","15:00","Europe/Helsinki");
assert.equal(context.zonedDateTimeParts(recurringWinter,"Europe/Helsinki").time,"15:00","Recurring event keeps wall-clock time in winter");
assert.equal(context.zonedDateTimeParts(recurringSummer,"Europe/Helsinki").time,"15:00","Recurring event keeps wall-clock time in summer");
const winterOffset=context.timeZoneOffsetAtDate("Europe/Helsinki","2027-01-15");
const summerOffset=context.timeZoneOffsetAtDate("Europe/Helsinki","2027-07-15");
assert.equal(winterOffset,120,"Helsinki winter UTC offset");
assert.equal(summerOffset,180,"Helsinki summer UTC offset");
assert.equal(summerOffset-winterOffset,60,"Helsinki recurring time follows the DST offset change");
const skipped=context.zonedDateTimeToTimestamp("2027-03-28","03:30","Europe/Helsinki");
assert.equal(context.zonedDateTimeParts(skipped,"Europe/Helsinki").time,"04:30","Spring DST gap moves forward");
const repeated=context.zonedDateTimeToTimestamp("2027-10-31","03:30","Europe/Helsinki");
assert.equal(repeated,Date.UTC(2027,9,31,0,30),"Ambiguous fall-back time selects earlier occurrence");
const helsinkiWinter=context.timeZoneOffsetAtDate("Europe/Helsinki","2027-01-15");
assert.equal(helsinkiWinter,120,"Helsinki winter UTC offset");
assert.equal(context.formatUtcOffset(helsinkiWinter),"UTC+02:00","UTC offset label");
assert.equal(context.eventTimeZoneLabel("Europe/Helsinki","2027-07-15"),"UTC+03:00","Helsinki summer UTC offset label");
assert.equal(context.eventTimeZoneLabel("Asia/Kolkata","2027-01-15"),"UTC+05:30","Half-hour UTC offset label");
assert.equal(context.eventTimeZoneLabel("Asia/Kathmandu","2027-01-15"),"UTC+05:45","Quarter-hour UTC offset label");
assert.equal(context.getLocalTimeZone(),"Asia/Yekaterinburg","Initial device timezone is cached");
const creationsAfterLocalZoneInit=formatterStats.created;
assert.equal(context.getLocalTimeZone(),"Asia/Yekaterinburg","Repeated device timezone reads return the cache");
assert.equal(formatterStats.created,creationsAfterLocalZoneInit,"Repeated local timezone reads do not create formatters");
const validityStart=formatterStats.created;
assert.equal(context.isValidEventTimeZone("America/Los_Angeles"),true,"Valid IANA timezone is accepted");
const validityAfterFirst=formatterStats.created;
assert.equal(validityAfterFirst-validityStart,1,"First validity check creates one validation formatter");
assert.equal(context.isValidEventTimeZone("America/Los_Angeles"),true,"Cached valid IANA timezone remains valid");
assert.equal(formatterStats.created,validityAfterFirst,"Repeated validity checks reuse cached result");
assert.equal(context.isValidEventTimeZone("Invalid/Not_A_Zone"),false,"Invalid IANA timezone is rejected");
const invalidAfterFirst=formatterStats.created;
assert.equal(context.isValidEventTimeZone("Invalid/Not_A_Zone"),false,"Cached invalid IANA timezone remains invalid");
assert.equal(formatterStats.created,invalidAfterFirst,"Repeated invalid checks reuse cached result");
const cachedEvent={date:"2027-01-15",endDate:"2027-01-15",a:"15:00",z:"16:00",timeZone:"Europe/Helsinki"};
const firstCachedTiming=context.eventTimingInLocalZone(cachedEvent,cachedEvent.date);
const timingCallsAfterFirst=formatterStats.partsCalls;
const secondCachedTiming=context.eventTimingInLocalZone(cachedEvent,cachedEvent.date);
assert.equal(secondCachedTiming.start.time,firstCachedTiming.start.time,"Repeated timing lookup returns the same start time");
assert.equal(formatterStats.partsCalls,timingCallsAfterFirst,"Repeated timing lookup skips Intl formatToParts work");
cachedEvent.a="16:00";
const editedTiming=context.eventTimingInLocalZone(cachedEvent,cachedEvent.date);
assert.equal(editedTiming.start.time,"19:00","Changing event start time invalidates timing cache");
assert.ok(formatterStats.partsCalls>timingCallsAfterFirst,"Edited event recalculates its timing");
simulatedDeviceZone="Europe/Helsinki";
assert.equal(context.refreshLocalTimeZone(),"Europe/Helsinki","Device timezone refresh detects a zone change");
const projectedAfterDeviceZoneChange=context.eventTimingInLocalZone(cachedEvent,cachedEvent.date);
assert.equal(projectedAfterDeviceZoneChange.start.time,"16:00","Device timezone change invalidates projected local timing");
assert.equal(projectedAfterDeviceZoneChange.startMs,editedTiming.startMs,"Changing device timezone preserves the event absolute instant");
assert.equal(projectedAfterDeviceZoneChange.timeZone,"Europe/Helsinki","Changing device timezone preserves the event IANA timezone");
const timingCallsAfterZoneChange=formatterStats.partsCalls;
context.eventTimingInLocalZone(cachedEvent,cachedEvent.date);
assert.equal(formatterStats.partsCalls,timingCallsAfterZoneChange,"Timing is cached again after device timezone change");
console.log("Timezone performance cache tests passed.");
console.log("Timezone conversion tests passed.");
