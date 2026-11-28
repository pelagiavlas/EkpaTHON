// Every date in the app: day, date, month, year — «Κυριακή 29 Νοεμβρίου 2026» (WCAG 3.1.4: no short forms).

const weekday = new Intl.DateTimeFormat("el-GR", { weekday: "long" });
const dayMonth = new Intl.DateTimeFormat("el-GR", { day: "numeric", month: "long" }); // "29 Νοεμβρίου"
const clock = new Intl.DateTimeFormat("el-GR", { hour: "2-digit", minute: "2-digit" });

/** "2026-11-29" is that day where the student is (not UTC); "2026-11-29T21:00:00" is that moment. */
function toDate(value: string | Date): Date {
  if (value instanceof Date) return value;
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return day ? new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3])) : new Date(value);
}

export function fullDate(value: string | Date): string {
  const d = toDate(value);
  const name = weekday.format(d);
  return `${name.charAt(0).toUpperCase()}${name.slice(1)} ${dayMonth.format(d)} ${d.getFullYear()}`;
}

/** «Κυριακή 29 Νοεμβρίου 2026, 18:30» */
export function fullDateTime(value: string | Date): string {
  const d = toDate(value);
  return `${fullDate(d)}, ${clock.format(d)}`;
}

/** After "στις"/"την": «την Κυριακή 29 Νοεμβρίου 2026» (the article follows the weekday). */
export function onDate(value: string | Date): string {
  const d = toDate(value);
  const article = d.getDay() === 6 ? "το" : "την"; // το Σάββατο, την Κυριακή...
  return `${article} ${fullDate(d)}`;
}
