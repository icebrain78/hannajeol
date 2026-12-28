// 구글 지도 링크(키 불필요)와 캘린더(ICS) 생성. 순수 함수.

export interface LinkStop {
  name: string;
  placeId?: string;
}

export function mapsSearchUrl(s: LinkStop): string {
  const u = new URLSearchParams({ api: "1", query: s.name });
  if (s.placeId) u.set("query_place_id", s.placeId);
  return `https://www.google.com/maps/search/?${u}`;
}

// 경유지는 URL에 적은 순서대로 표시된다(자동 정렬 없음). 모바일 브라우저는 경유지 3개까지.
export function mapsDirUrl(stops: LinkStop[]): string | null {
  if (stops.length < 2) return null;
  const first = stops[0];
  const last = stops[stops.length - 1];
  const mid = stops.slice(1, -1);
  const u = new URLSearchParams({ api: "1", origin: first.name, destination: last.name });
  if (mid.length) u.set("waypoints", mid.map((s) => s.name).join("|"));
  if (stops.every((s) => s.placeId)) {
    u.set("origin_place_id", first.placeId!);
    u.set("destination_place_id", last.placeId!);
    if (mid.length) u.set("waypoint_place_ids", mid.map((s) => s.placeId!).join("|"));
  }
  return `https://www.google.com/maps/dir/?${u}`;
}

export function nextSaturday(now: Date, tz: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    weekday: "short",
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  const d = new Date(Date.UTC(Number(get("year")), Number(get("month")) - 1, Number(get("day"))));
  d.setUTCDate(d.getUTCDate() + ((6 - dow + 7) % 7));
  return d.toISOString().slice(0, 10);
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

export interface IcsStop {
  time: string; // HH:MM
  durMin: number;
  summary: string;
  location: string;
  url?: string;
  desc?: string;
}

export function buildIcs(opts: { calName: string; date: string; stops: IcsStop[]; host: string; now: Date }): string {
  const ymd = opts.date.replace(/-/g, "");
  const stamp = opts.now.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//hannajeol//ko", `X-WR-CALNAME:${esc(opts.calName)}`, "CALSCALE:GREGORIAN"];
  opts.stops.forEach((s, i) => {
    const [h, m] = s.time.split(":").map(Number);
    const start = h * 60 + m;
    const end = start + s.durMin;
    const t = (min: number) => `${ymd}T${String(Math.floor(min / 60)).padStart(2, "0")}${String(min % 60).padStart(2, "0")}00`;
    lines.push(
      "BEGIN:VEVENT",
      `UID:${ymd}-${i}-${opts.host}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${t(start)}`, // 시간대 없는 현지 시각
      `DTEND:${t(end)}`,
      `SUMMARY:${esc(s.summary)}`,
      `LOCATION:${esc(s.location)}`,
    );
    if (s.url) lines.push(`URL:${s.url}`);
    if (s.desc) lines.push(`DESCRIPTION:${esc(s.desc)}`);
    lines.push("END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return lines.join("\r\n") + "\r\n";
}
