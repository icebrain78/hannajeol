/** @jsxImportSource hono/jsx */
import { JpAreaMap, jpArea, JpPref, KrAreaMap, jpInPref, krArea, mapPaths, prefName } from "./_lib/maps";
import { Hono } from "hono";
import type { Context } from "hono";
import { AppError } from "./_lib/cache";
import type { Env, Mode } from "./_lib/cache";
import { chooseCourse, PENALTY_KM_PER_MODEL, slotsFor } from "./_lib/course";
import { businessStatus, fetchTour, fetchWeather, reserveStatus } from "./_lib/extras";
import type { Weather } from "./_lib/parse";
import type { Candidate, CoursePlan, Plan, SlotDef } from "./_lib/course";
import { CATS, fetchRegions, fetchSnapshot } from "./_lib/genrank";
import type { RegionLite, Snapshot } from "./_lib/genrank";
import { buildIcs, mapsSearchUrl, nextSaturday } from "./_lib/links";
import { lookupGeos } from "./_lib/places";
import { ErrorPage, Home, Layout, RegionPage } from "./_lib/view";

const app = new Hono<{ Bindings: Env }>();
const TZ: Record<Mode, string> = { kr: "Asia/Seoul", jp: "Asia/Tokyo" };
const POOL = 3; // 칸마다 후보 수

const page = (c: Context, node: unknown, status: 200 | 404 | 503 = 200, cache = "public, max-age=600, s-maxage=3600") => {
  c.header("Cache-Control", status === 200 ? cache : "no-store");
  return c.html(`<!DOCTYPE html>${String(node)}`, status);
};

function parseOpts(c: Context, mode: Mode, region: RegionLite) {
  const plan: Plan = c.req.query("plan") === "full" ? "full" : "half";
  const hasSpa = region.cats.includes("places-bathhouses");
  const q = c.req.query("spa");
  const spa = hasSpa && (q ?? (mode === "jp" ? "1" : "0")) === "1";
  const dq = c.req.query("d") ?? "";
  const date = /^\d{4}-\d{2}-\d{2}$/.test(dq) ? dq : nextSaturday(new Date(), TZ[mode]);
  return { plan, spa, spaAuto: q === undefined || q === "auto", date, bot: BOT.test(c.req.header("user-agent") ?? "") };
}

const BOT = /bot\b|bot\/|crawler|spider|slurp|facebookexternalhit/i;

interface Built {
  course: CoursePlan | null;
  snaps: Record<string, Snapshot | null>;
  geoLimited: boolean;
  errors: string[];
  spa: boolean;
  weather: Weather | null;
  closed: string[];
  statusChecked: boolean;
  penaltyKm: number;
}

interface BuildOpts {
  plan: Plan;
  spa: boolean;
  spaAuto: boolean; // 사용자가 온천 여부를 고르지 않았으면 비 오는 날 자동으로 넣는다
  date: string;
  bot: boolean; // 검색 로봇에게는 저장된 값만 보여줘 호출·저장 한도를 아낀다
}

async function build(env: Env, mode: Mode, region: RegionLite, o: BuildOpts): Promise<Built> {
  const errors: string[] = [];
  const snaps: Record<string, Snapshot | null> = {};
  const pools: Record<string, Candidate[]> = {};
  const label = mode === "jp" ? (region.labelJa ?? region.label) : region.label;
  const lang = mode === "jp" ? "ja" : "ko";
  let geoMiss = 0;
  const slotsOf = (spa: boolean) => slotsFor(o.plan, spa).filter((s) => region.cats.includes(s.cat));
  const load = (cats: string[]) =>
    Promise.all(
      cats.map(async (cat) => {
        try {
          snaps[cat] = await fetchSnapshot(env, mode, `${cat}--${region.slug}`);
        } catch (e) {
          snaps[cat] = null;
          errors.push(e instanceof AppError ? e.code : "UNKNOWN");
          return;
        }
        const places = snaps[cat]!.places.slice(0, POOL);
        const geos = await lookupGeos(env, `${mode}:${region.slug}:${cat}`, places, label, lang, mode, !o.bot);
        geoMiss += geos.filter((g) => !g).length;
        pools[cat] = places.map((place, i) => ({ place, geo: geos[i]! }));
      }),
    );

  let spa = o.spa;
  await load([...new Set(slotsOf(spa).map((s) => s.cat))]);
  const at = Object.values(pools).flat().find((c) => c.geo)?.geo;
  const weather = at && !o.bot ? await fetchWeather(env, at.lat, at.lng, o.date) : null;
  if (weather?.rainy && o.spaAuto && !spa && region.cats.includes("places-bathhouses")) {
    spa = true;
    await load(["places-bathhouses"]);
  }
  const penalty = weather?.rainy ? PENALTY_KM_PER_MODEL / 2 : PENALTY_KM_PER_MODEL; // 비 오면 이동 거리를 두 배로 무겁게 본다
  const choose = () => (Object.keys(pools).length ? chooseCourse(slotsOf(spa), pools, penalty) : null);

  // 고른 곳의 영업 상태를 확인하고, 쉬거나 문 닫은 곳은 빼고 다시 고른다
  const closed: string[] = [];
  const status = new Map<string, string | null>();
  let course = choose();
  let statusChecked = false;
  for (let round = 0; round < 3 && course && !o.bot; round++) {
    const todo = course.stops.filter((s) => s.geo && !status.has(s.geo.placeId));
    if (todo.length && !(await reserveStatus(env, todo.length))) break;
    await Promise.all(todo.map(async (s) => status.set(s.geo!.placeId, await businessStatus(env, s.geo!.placeId))));
    const bad = course.stops.filter((s) => s.geo && (status.get(s.geo.placeId) ?? "").startsWith("CLOSED"));
    statusChecked = course.stops.length > 0 && course.stops.every((s) => s.geo && status.get(s.geo.placeId));
    if (!bad.length) break;
    for (const b of bad) {
      closed.push(`${b.place.name} (${status.get(b.geo!.placeId) === "CLOSED_PERMANENTLY" ? "폐업" : "임시 휴업"})`);
      pools[b.slot.cat] = pools[b.slot.cat]!.filter((c) => c.place.id !== b.place.id);
    }
    course = choose();
    statusChecked = false;
  }
  return { course, snaps, geoLimited: geoMiss > 0 && !env.GOOGLE_MAPS_API_KEY, errors, spa, weather, closed, statusChecked, penaltyKm: penalty };
}

async function loadRegions(c: Context<{ Bindings: Env }>, mode: Mode) {
  try {
    return { regions: await fetchRegions(c.env, mode), error: null as string | null };
  } catch (e) {
    return { regions: [] as RegionLite[], error: e instanceof AppError ? e.code : "UNKNOWN" };
  }
}

const unavailable = (c: Context, code: string) =>
  page(
    c,
    <Layout title="잠시 뒤 다시 열어 주세요 | 한나절" description="데이터를 불러오지 못했습니다." path={new URL(c.req.url).pathname} origin={new URL(c.req.url).origin} noindex>
      <ErrorPage
        title="데이터를 불러오지 못했습니다"
        body={code === "BUDGET" || code === "RATE_LIMITED" || code === "QUOTA_EXCEEDED" ? "오늘 GenRank 호출 한도에 도달했습니다. 내일 다시 열어 주세요." : `GenRank 응답을 받지 못했습니다. 잠시 뒤 다시 열어 주세요. (오류 코드: ${code})`}
      />
    </Layout>,
    503,
  );

const home = (mode: Mode) => async (c: Context<{ Bindings: Env }>) => {
  const { regions, error } = await loadRegions(c, mode);
  if (error) return unavailable(c, error);
  const u = new URL(c.req.url);
  const title = mode === "kr" ? "한나절 | 여러 AI가 이번 주 추천한 곳으로 짠 하루 코스" : "한나절 일본 | 일본어 AI가 추천한 곳으로 짠 도시 코스";
  const desc = mode === "kr" ? "지역을 고르면 여러 AI가 함께 추천한 카페·식당으로 순서와 지도 경로를 짜 줍니다. 출처: GenRank.com" : "일본 도시를 고르면 일본어 AI가 추천한 카페·식당·온천으로 코스와 지도 경로를 짜 줍니다. 출처: GenRank.com";
  return page(c, <Layout title={title} description={desc} path={mode === "kr" ? "/" : "/jp"} origin={u.origin} mode={mode}><Home mode={mode} regions={regions} /></Layout>);
};
app.get("/", home("kr"));
app.get("/jp", home("jp"));

const notFoundRegion = (c: Context, mode: Mode) => {
  const u = new URL(c.req.url);
  return page(c, <Layout title="찾을 수 없는 지역 | 한나절" description="없는 지역입니다." path={u.pathname} origin={u.origin} noindex mode={mode}><ErrorPage title="없는 지역입니다" body="지도에서 지역을 다시 골라 주세요." /></Layout>, 404);
};

app.get("/map/kr/:slug", async (c) => {
  const u = new URL(c.req.url);
  const slug = c.req.param("slug");
  const area = krArea(slug);
  if (!area) return notFoundRegion(c, "kr");
  const { regions, error } = await loadRegions(c, "kr");
  if (error) return unavailable(c, error);
  return page(c, <Layout title={`${area.name} 코스 지도 | 한나절`} description={`${area.name}에서 하루 코스를 짤 수 있는 시·군·구를 지도에서 고르세요. 출처: GenRank.com`} path={u.pathname} origin={u.origin} mode="kr"><KrAreaMap slug={slug} regions={regions} /></Layout>);
});

app.get("/map/jp-area/:area", async (c) => {
  const u = new URL(c.req.url);
  const key = c.req.param("area");
  const area = jpArea(key);
  if (!area) return notFoundRegion(c, "jp");
  const { regions, error } = await loadRegions(c, "jp");
  if (error) return unavailable(c, error);
  return page(c, <Layout title={`일본 ${area.name} 코스 지도 | 한나절`} description={`일본 ${area.name}에서 하루 코스를 짤 수 있는 도시를 지도에서 고르세요. 출처: GenRank.com`} path={u.pathname} origin={u.origin} mode="jp"><JpAreaMap area={key} regions={regions} /></Layout>);
});

app.get("/map/jp/:id", async (c) => {
  const u = new URL(c.req.url);
  const id = Number(c.req.param("id"));
  const name = prefName(id);
  if (!name) return notFoundRegion(c, "jp");
  const { regions, error } = await loadRegions(c, "jp");
  if (error) return unavailable(c, error);
  if (!jpInPref(id, regions).length) return notFoundRegion(c, "jp");
  return page(c, <Layout title={`일본 ${name} 코스 도시 | 한나절`} description={`일본 ${name}에서 하루 코스를 짤 수 있는 도시 목록. 출처: GenRank.com`} path={u.pathname} origin={u.origin} mode="jp"><JpPref id={id} regions={regions} /></Layout>);
});

const regionRoute = (mode: Mode) => async (c: Context<{ Bindings: Env }>) => {
  const u = new URL(c.req.url);
  const { regions, error } = await loadRegions(c, mode);
  if (error) return unavailable(c, error);
  const region = regions.find((r) => r.slug === c.req.param("slug"));
  if (!region) {
    return notFoundRegion(c, mode);
  }
  const o = parseOpts(c, mode, region);
  const b = await build(c.env, mode, region, o);
  const at = b.course?.stops.find((s) => s.geo)?.geo;
  const tour = mode === "kr" && at && !o.bot ? await fetchTour(c.env, at, o.date) : { events: [], spots: [] };
  const week = Object.values(b.snaps).find((s) => s)?.weekStart;
  const title = `${region.label} 한나절 코스 | AI 추천으로 짠 하루`;
  const desc = `${region.label}에서 여러 AI가 함께 추천한 카페·식당${region.cats.includes("places-bathhouses") ? "·온천" : ""}으로 짠 코스와 지도 경로.${week ? ` ${week} 주 측정.` : ""} 출처: GenRank.com`;
  const indexable = (b.course?.stops.length ?? 0) >= 2;
  return page(c, <Layout title={title} description={desc} path={`/${mode}/${region.slug}`} origin={u.origin} mode={mode} noindex={!indexable}><RegionPage mode={mode} region={region} plan={o.plan} spaAuto={o.spaAuto} date={o.date} tour={tour} {...b} /></Layout>, 200, "private, no-cache");
};
app.get("/kr/:slug", regionRoute("kr"));
app.get("/jp/:slug", regionRoute("jp"));

app.get("/ics/:mode/:file", async (c) => {
  const mode = c.req.param("mode") === "jp" ? "jp" : "kr";
  const slug = c.req.param("file").replace(/\.ics$/, "");
  const { regions, error } = await loadRegions(c, mode);
  const region = regions.find((r) => r.slug === slug);
  if (error || !region) return c.text("not found", 404);
  const o = parseOpts(c, mode, region);
  const b = await build(c.env, mode, region, o);
  const stops = b.course?.stops ?? [];
  if (stops.length < 2) return c.text("코스가 없습니다", 404);
  const week = Object.values(b.snaps).find((s) => s)?.weekStart ?? "";
  const ics = buildIcs({
    calName: `${region.label} 한나절`,
    date: o.date,
    host: new URL(c.req.url).host,
    now: new Date(),
    stops: stops.map((s) => ({
      time: s.slot.time,
      durMin: s.slot.durMin,
      summary: `${s.slot.label}: ${s.place.name}`,
      location: s.place.name,
      url: mapsSearchUrl({ name: s.place.name, placeId: s.geo?.placeId }),
      desc: `한나절 · AI 답변에 나온 곳(품질 보증 아님) · 출처: GenRank.com${week ? ` · ${week} 주 측정` : ""}`,
    })),
  });
  return new Response(ics, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="hannajeol-${mode}-${slug}.ics"`, "Cache-Control": "private, no-cache" },
  });
});

app.get("/robots.txt", (c) => c.text(`User-agent: *\nAllow: /\nSitemap: ${new URL(c.req.url).origin}/sitemap.xml\n`));

app.get("/sitemap.xml", async (c) => {
  const origin = new URL(c.req.url).origin;
  const urls = [`${origin}/`, `${origin}/jp`, ...mapPaths().map((p) => origin + p)];
  for (const mode of ["kr", "jp"] as Mode[]) {
    const { regions } = await loadRegions(c, mode);
    for (const r of regions) urls.push(`${origin}/${mode}/${r.slug}`);
  }
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `<url><loc>${u}</loc></url>`).join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
});

app.get("/api/health", (c) => c.json({ ok: true }));

app.notFound((c) => {
  const u = new URL(c.req.url);
  return page(c, <Layout title="찾을 수 없는 페이지 | 한나절" description="없는 페이지입니다." path={u.pathname} origin={u.origin} noindex><ErrorPage title="없는 페이지입니다" body="주소를 확인하거나 처음으로 돌아가세요." /></Layout>, 404);
});

export const onRequest: PagesFunction<Env> = (ctx) =>
  app.fetch(ctx.request, ctx.env, {
    waitUntil: (p) => ctx.waitUntil(p),
    passThroughOnException: () => ctx.passThroughOnException(),
    props: {},
  });
