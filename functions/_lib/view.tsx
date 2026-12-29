/** @jsxImportSource hono/jsx */
import type { Child } from "hono/jsx";
import type { Mode } from "./cache";
import type { CoursePlan, Plan } from "./course";
import type { RegionLite, Snapshot } from "./genrank";
import { SITE } from "./genrank";
import { Icon, SKY_LABEL } from "./icons";
import { mapsDirUrl, mapsSearchUrl } from "./links";
import type { TourItem, Weather } from "./parse";
import { Credit, JpMap, KrMap } from "./maps";

export const MODE_LABEL: Record<Mode, string> = { kr: "국내", jp: "일본" };

export function Layout(props: { title: string; description: string; path: string; origin: string; noindex?: boolean; mode?: Mode; children?: Child }) {
  const url = props.origin + props.path;
  return (
    <html lang="ko">
      <head>
        <meta charset="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>{props.title}</title>
        <meta name="description" content={props.description} />
        {props.noindex ? <meta name="robots" content="noindex" /> : null}
        <link rel="canonical" href={url} />
        <meta property="og:type" content="website" />
        <meta property="og:title" content={props.title} />
        <meta property="og:description" content={props.description} />
        <meta property="og:url" content={url} />
        <meta property="og:image" content={`${props.origin}/og.png`} />
        <meta name="twitter:card" content="summary_large_image" />
        <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
        <link rel="stylesheet" href="/style.css" />
      </head>
      <body>
        <div class="top">
          <header class="wrap brand">
            <a href="/">한나절</a>
            <nav aria-label="지역 범위">
              <a href="/" aria-current={props.mode === "kr" ? "page" : undefined}>국내</a>
              <a href="/jp" aria-current={props.mode === "jp" ? "page" : undefined}>일본</a>
            </nav>
          </header>
        </div>
        <div class="wrap">
          {props.children}
          <footer>
            <p>출처: GenRank.com</p>
            <p>AI 답변에 나온 곳을 모은 것이며 품질이나 영업 여부를 보증하지 않습니다. 방문 전에 영업시간을 확인하세요.</p>
          </footer>
        </div>
      </body>
    </html>
  );
}

export function Home(props: { mode: Mode; regions: RegionLite[] }) {
  const major = props.regions.filter((r) => r.level === "sido");
  const minor = props.regions.filter((r) => r.level !== "sido");
  const lang = props.mode === "jp" ? "ja" : "ko";
  const list = (rs: RegionLite[]) => (
    <ul class="regions">
      {rs.map((r) => (
        <li>
          <a href={`/${props.mode}/${r.slug}`}>{r.label}</a>
          {props.mode === "jp" && r.nameJa ? <span lang={lang} class="sub"> {r.nameJa}</span> : null}
        </li>
      ))}
    </ul>
  );
  return (
    <main>
      <div class="hero">
        <div>
          <p class="eyebrow">{props.mode === "kr" ? "GenRank.com 데이터로 짠 코스" : "GenRank.com 일본어 데이터로 짠 코스"}</p>
          <h1>
            {props.mode === "kr" ? (
              <>
                AI가 함께
                <br />
                추천한 곳으로
              </>
            ) : (
              "일본 AI 답에 나온"
            )}
            <br />
            {props.mode === "kr" ? "짠 하루 코스." : "도시 코스."}
          </h1>
          <p class="lead">
            {props.mode === "kr"
              ? "지도에서 지역을 고르면, 이번 주 여러 AI가 추천한 카페와 식당을 가까운 순서로 이어 드립니다."
              : "일본어로 물었을 때 AI가 추천한 카페·식당·온천을 이어 드립니다. 월 1회 측정이며 장소 이름은 일본어 원문입니다."}
          </p>
        </div>
        <div class="panel mapbox">{props.mode === "kr" ? <KrMap regions={props.regions} /> : <JpMap regions={props.regions} />}</div>
      </div>
      <details class="all">
        <summary>이름 목록으로 고르기 ({props.regions.length}곳)</summary>
        {major.length ? (
          <>
            <h2 class="sec">{props.mode === "kr" ? "시·도" : "주요 도시"}</h2>
            {list(major)}
          </>
        ) : null}
        {minor.length ? (
          <>
            <h2 class="sec">{props.mode === "kr" ? "시·군·구" : "도시"}</h2>
            {list(minor)}
          </>
        ) : null}
      </details>
      <Credit mode={props.mode} />
    </main>
  );
}

export interface RegionViewProps {
  mode: Mode;
  region: RegionLite;
  plan: Plan;
  spa: boolean;
  spaAuto: boolean;
  penaltyKm: number;
  date: string;
  course: CoursePlan | null;
  snaps: Record<string, Snapshot | null>;
  geoLimited: boolean;
  errors: string[];
  weather: Weather | null;
  closed: string[];
  statusChecked: boolean;
  tour: { events: TourItem[]; spots: TourItem[] };
}

export function RegionPage(p: RegionViewProps) {
  const lang = p.mode === "jp" ? "ja" : "ko";
  const stops = p.course?.stops ?? [];
  const okAi = Math.max(0, ...Object.values(p.snaps).map((s) => s?.modelsOk ?? 0));
  const qs = (o: Record<string, string>) => new URLSearchParams({ plan: p.plan, spa: p.spaAuto && p.mode === "kr" ? "auto" : p.spa ? "1" : "0", d: p.date, ...o }).toString();
  const dir = mapsDirUrl(stops.map((s) => ({ name: s.place.name, placeId: s.geo?.placeId })));
  const weeks = [...new Set(Object.values(p.snaps).filter((s): s is Snapshot => !!s).map((s) => s.weekStart))];
  const used = [...new Set(stops.map((s) => s.slot.cat))];
  const hasSpa = p.region.cats.includes("places-bathhouses");
  return (
    <main>
      <div class="head">
        <p class="eyebrow">{p.mode === "kr" ? "국내" : "일본"} · 지역 코스</p>
        <h1>{p.region.label} 한나절</h1>
        <p class="sub">
          {weeks.length ? <span>{weeks.join(", ")} 주 측정</span> : null}
          <span>AI {okAi || "여러"}종의 답에서 고른 곳</span>
          {p.mode === "jp" && p.region.nameJa ? <span lang="ja">{p.region.nameJa}</span> : null}
        </p>
      </div>

      {p.weather ? (
        <div class="weather">
          <div class="wx-sky">
            <Icon name={p.weather.sky} size={36} />
            <span>
              <b>{Number(p.date.slice(5, 7))}월 {Number(p.date.slice(8, 10))}일</b>
              {SKY_LABEL[p.weather.sky]}
            </span>
          </div>
          <span class="wx-val" title="최저·최고 기온">
            <Icon name="temp" />
            <span class="sr">최저·최고 기온</span>
            {Math.round(p.weather.tMin)}° / {Math.round(p.weather.tMax)}°
          </span>
          <span class="wx-val" title="비·눈 올 확률">
            <Icon name="drop" />
            <span class="sr">비·눈 올 확률</span>
            {p.weather.rainPct}%
          </span>
          {p.weather.rainy ? <span class="wx-tip">가까운 곳 위주{p.spa && hasSpa ? " · 온천 포함" : ""}</span> : null}
          <a class="wx-by" href="https://open-meteo.com/" rel="noopener">Weather data by Open-Meteo.com</a>
        </div>
      ) : null}

      {p.tour.events.length || p.tour.spots.length ? (
        <section class="tour">
          <TourList title="이 날 근처 행사" items={p.tour.events} />
          <TourList title="가까운 볼거리" items={p.tour.spots} />
          <p class="by">자료·사진: 한국관광공사 TourAPI. 행사 일정은 바뀔 수 있습니다.</p>
        </section>
      ) : null}

      {p.closed.length ? (
        <p class="notice">
          지도에서 영업 중이 아닌 것으로 확인돼 뺐습니다: <span lang={lang}>{p.closed.join(", ")}</span> · <span translate="no">Google Maps</span>
        </p>
      ) : null}

      <form class="opts" method="get" action={`/${p.mode}/${p.region.slug}`}>
        <label>
          길이
          <select name="plan">
            <option value="half" selected={p.plan === "half"}>한나절 (낮)</option>
            <option value="full" selected={p.plan === "full"}>하루 (저녁까지)</option>
          </select>
        </label>
        {hasSpa ? (
          <label>
            온천·사우나
            <select name="spa">
              {p.mode === "kr" ? <option value="auto" selected={p.spaAuto}>비 오면 넣기</option> : null}
              <option value="1" selected={p.spa && !(p.spaAuto && p.mode === "kr")}>넣기</option>
              <option value="0" selected={!p.spa && !(p.spaAuto && p.mode === "kr")}>빼기</option>
            </select>
          </label>
        ) : null}
        <label>
          날짜
          <input type="date" name="d" value={p.date} />
        </label>
        <button type="submit">코스 다시 짜기</button>
      </form>

      {stops.length < 2 ? (
        <section class="state">
          <h2>코스를 짤 만큼 답이 모이지 않았습니다</h2>
          <p>
            {p.errors.length
              ? `GenRank 데이터를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요. (오류 코드: ${[...new Set(p.errors)].join(", ")})`
              : "이 지역은 이번 측정에서 카페·식당 답이 충분하지 않습니다. 다른 지역을 골라 보세요."}
          </p>
          <p><a href={p.mode === "kr" ? "/" : "/jp"}>지역 목록으로</a></p>
        </section>
      ) : (
        <div class="cols">
          <ol class="course panel">
            {stops.map((s, i) => {
              const total = p.snaps[s.slot.cat]?.modelsOk ?? okAi;
              return (
                <>
                  <li class="stop">
                    <div class="t">{s.slot.time}</div>
                    <div>
                      <p class="slot">{s.slot.label}</p>
                      <h2 lang={lang}>{s.place.name}</h2>
                      <p class="meta">
                        <span class="dots" aria-hidden="true">
                          {Array.from({ length: total }, (_, k) => (
                            <i class={k < s.place.models ? "f" : ""}></i>
                          ))}
                        </span>
                        이번 측정에서 AI {total}종 중 {s.place.models}종이 언급
                      </p>
                      {s.place.trials4w ? (
                        <p class="trend">
                          {(s.place.answers4w ?? 0) <= s.place.models ? <b>최근 4주 중 이번 주에 처음 나옴</b> : `최근 4주 답 ${s.place.trials4w}개 중 ${s.place.answers4w}개에 나옴`}
                        </p>
                      ) : null}
                      {s.alts.length ? (
                        <p class="alts" lang={lang}>같은 칸의 다른 후보: {s.alts.map((a) => a.name).join(", ")}</p>
                      ) : null}
                      <p class="acts">
                        <a href={mapsSearchUrl({ name: s.place.name, placeId: s.geo?.placeId })} rel="noopener">지도에서 열기</a>
                        {p.mode === "kr" ? (
                          <a href={`${SITE.kr}/e/${encodeURIComponent(s.place.slug)}`} rel="noopener">GenRank에서 보기</a>
                        ) : null}
                      </p>
                    </div>
                  </li>
                  {i < stops.length - 1 && p.course?.legsKm[i] != null ? <li class="leg">다음 장소까지 직선 약 {p.course!.legsKm[i]!.toFixed(1)}km</li> : null}
                </>
              );
            })}
          </ol>

          <aside>
            <div class="panel actions">
              {dir ? <a class="btn main" href={dir} rel="noopener">전체 경로를 지도로 열기</a> : null}
              <a class="btn" href={`/ics/${p.mode}/${p.region.slug}.ics?${qs({})}`}>캘린더에 넣기 (.ics)</a>
            </div>
            <div class="panel">
              <h2>근거가 된 질문 (GenRank.com)</h2>
              <ul class="src">
                {used.map((cat) => {
                  const sn = p.snaps[cat];
                  return sn ? (
                    <li>
                      <a href={`${SITE[p.mode]}/q/${sn.slug}`} rel="noopener" lang={lang}>{sn.questionText}</a>
                    </li>
                  ) : null;
                })}
              </ul>
            </div>
            {used.some((cat) => p.snaps[cat]?.sources.length) ? (
              <div class="panel">
                <h2>AI가 답하며 근거로 본 글</h2>
                <ul class="src">
                  {used.flatMap((cat) => (p.snaps[cat]?.sources ?? []).slice(0, 2)).filter((x) => /^https?:/.test(x.url)).map((x) => (
                    <li>
                      <a href={x.url} rel="noopener nofollow" lang={lang}>{x.title || x.domain}</a>
                      <span class="dom">{x.domain}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
            <p class="note">
              {p.statusChecked ? (
                <>
                  코스의 모든 장소가 영업 중으로 표시됨을 확인했습니다(영업시간은 별도 확인). <span translate="no">Google Maps</span>
                </>
              ) : (
                "일부 장소의 영업 상태는 확인하지 못했습니다."
              )}
            </p>
            <p class="note">
              {p.course?.optimized
                ? `같은 칸의 상위 후보 중 직선거리 합계가 짧은 조합을 골랐습니다(합계 약 ${p.course.totalKm!.toFixed(1)}km). 언급한 AI가 한 종 적은 후보는 ${p.penaltyKm}km 이동과 같은 비용으로 셉니다. 실제 도로·대중교통 경로가 아니라 직선거리 기준입니다.`
                : p.geoLimited
                  ? "오늘의 위치 조회 한도에 도달해 이동 거리는 반영하지 못했고, AI 언급이 많은 순으로 짰습니다."
                  : "일부 장소의 위치를 찾지 못해 이동 거리는 반영하지 못했고, AI 언급이 많은 순으로 짰습니다."}
              {" "}지도 경로는 모바일 브라우저에서 경유지가 3곳까지만 표시됩니다.
            </p>
          </aside>
        </div>
      )}
    </main>
  );
}

function TourList(props: { title: string; items: TourItem[] }) {
  if (!props.items.length) return null;
  return (
    <div>
      <h2>{props.title}</h2>
      <ul class="cards">
        {props.items.map((t) => (
          <li>
            <a href={mapsSearchUrl({ name: `${t.title} ${t.addr}`.trim() })} rel="noopener">
              <span class={t.noCrop ? "thumb fit" : "thumb"}>
                {t.img ? <img src={t.img} alt="" loading="lazy" decoding="async" /> : <Icon name="pin" size={20} />}
              </span>
              <span class="info">
                <strong>{t.title}</strong>
                <span>
                  {t.period ? <b>{t.period}</b> : null}
                  {t.addr.split(" ")[1] ?? ""} {t.km.toFixed(1)}km
                </span>
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ErrorPage(props: { title: string; body: string }) {
  return (
    <main>
      <section class="state">
        <h2>{props.title}</h2>
        <p>{props.body}</p>
        <p><a href="/">처음으로</a></p>
      </section>
    </main>
  );
}
