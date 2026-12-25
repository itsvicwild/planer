const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const html = fs.readFileSync("index.html", "utf8");
const start = html.indexOf("const TIME_ZONE_FORMATTERS=");
const marker = "let LAST_DETECTED_TIME_ZONE=getLocalTimeZone(),LEGACY_EVENT_ZONE_MIGRATION_PENDING=false;";
const end = html.indexOf(marker, start) + marker.length;
assert.ok(start >= 0 && end > start, "Timezone helpers were not found in index.html");
const context = {
 Date, Intl, Math, Map, Set, Number, String,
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
console.log("Timezone conversion tests passed.");
