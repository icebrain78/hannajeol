import { nearby, pickWeather } from "../functions/_lib/parse.ts";
import assert from "node:assert/strict";
import { chooseCourse, haversineKm, slotsFor } from "../functions/_lib/course.ts";
import { buildIcs, mapsDirUrl, nextSaturday } from "../functions/_lib/links.ts";

const P = (id: string, models: number, rank = 1) => ({ id, slug: id, name: id, models, meanRank: rank });
const G = (lat: number, lng: number) => ({ placeId: "pid-" + lat, lat, lng });

// 1) 같은 합의라면 이동이 짧은 조합을 고른다
{
  const pools = {
    "places-cafes": [
      { place: P("cafeFar", 5), geo: G(35.5, 129.5) },
      { place: P("cafeNear", 5), geo: G(35.1, 129.0) },
      { place: P("cafe3", 4), geo: G(35.2, 129.1) },
    ],
    "places-dining": [
      { place: P("dinA", 5), geo: G(35.101, 129.001) },
      { place: P("dinB", 4), geo: G(35.3, 129.3) },
    ],
  };
  const plan = chooseCourse(slotsFor("half", false), pools);
  assert.deepEqual(plan.stops.map((s) => s.place.id), ["cafeNear", "dinA", "cafe3"]);
  assert.ok(plan.optimized);
  assert.ok(plan.totalKm! < 40);
}
// 2) 좌표가 없으면 합의 순으로, optimized=false
{
  const pools = {
    "places-cafes": [{ place: P("c1", 5) }, { place: P("c2", 3) }],
    "places-dining": [{ place: P("d1", 4) }, { place: P("d2", 4) }],
  };
  const plan = chooseCourse(slotsFor("half", false), pools);
  assert.deepEqual(plan.stops.map((s) => s.place.id), ["c1", "d1", "c2"]);
  assert.equal(plan.optimized, false);
  assert.equal(plan.totalKm, null);
}
// 3) 후보가 1개뿐인 종류의 두 번째 칸은 빠진다(중복 방지)
{
  const pools = { "places-cafes": [{ place: P("only", 5) }], "places-dining": [{ place: P("d1", 4) }] };
  const plan = chooseCourse(slotsFor("full", false), pools);
  assert.deepEqual(plan.stops.map((s) => s.slot.id), ["cafe-am", "lunch"]);
}
// 4) 빈 후보
assert.equal(chooseCourse(slotsFor("half", true), {}).stops.length, 0);
// 5) 거리 계산(서울-부산 약 325km)
assert.ok(Math.abs(haversineKm({ lat: 37.5665, lng: 126.978 }, { lat: 35.1796, lng: 129.0756 }) - 325) < 10);
// 6) 지도 링크: 경유지 순서 유지, 장소 ID는 전부 있을 때만
{
  const u = mapsDirUrl([{ name: "A", placeId: "1" }, { name: "B", placeId: "2" }, { name: "C", placeId: "3" }])!;
  assert.match(u, /origin=A/);
  assert.match(u, /waypoints=B/);
  assert.match(u, /waypoint_place_ids=2/);
  assert.doesNotMatch(mapsDirUrl([{ name: "A", placeId: "1" }, { name: "B" }])!, /place_id/);
  assert.equal(mapsDirUrl([{ name: "A" }]), null);
}
// 7) 다음 토요일, ICS 형식
assert.equal(nextSaturday(new Date("2026-12-28T10:00:00Z"), "Asia/Seoul"), "2027-01-02");
assert.equal(nextSaturday(new Date("2027-01-02T01:00:00Z"), "Asia/Seoul"), "2027-01-02");
{
  const ics = buildIcs({
    calName: "부산, 한나절",
    date: "2027-01-02",
    stops: [{ time: "10:30", durMin: 60, summary: "카페: A", location: "A" }],
    host: "x.test",
    now: new Date("2026-12-28T00:00:00Z"),
  });
  assert.match(ics, /DTSTART:20270102T103000\r\n/);
  assert.match(ics, /DTEND:20270102T113000\r\n/);
  assert.match(ics, /X-WR-CALNAME:부산\\, 한나절/);
}
// 날씨: 예보 범위 밖이면 null, 비 확률 60% 이상이면 비
const daily = { time: ["2027-01-02"], precipitation_probability_max: [70], temperature_2m_max: [8], temperature_2m_min: [1] };
assert.equal(pickWeather(daily, "2027-01-02")?.rainy, true);
assert.equal(pickWeather(daily, "2027-03-01"), null);
// 행사: 날짜가 기간 안이고 가까운 것만
const ev = [
  { title: "안", mapx: "129.0", mapy: "35.1", eventstartdate: "20270101", eventenddate: "20270110" },
  { title: "지난", mapx: "129.0", mapy: "35.1", eventstartdate: "20261201", eventenddate: "20261210" },
  { title: "먼", mapx: "126.9", mapy: "37.5", eventstartdate: "20270101", eventenddate: "20270110" },
];
assert.deepEqual(nearby(ev, { lat: 35.1, lng: 129.0 }, 30, "2027-01-02").map((x) => x.title), ["안"]);

assert.equal(pickWeather({ ...daily, weather_code: [73] }, "2027-01-02")?.sky, "snow");
console.log("모든 테스트 통과");
