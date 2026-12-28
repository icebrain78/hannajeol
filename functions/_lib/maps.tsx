/** @jsxImportSource hono/jsx */
import geoJson from "./geo.json";
import type { RegionLite } from "./genrank";

interface Shape { name: string; d: string; x: number; y: number; slug?: string | null; full?: string; id?: number }
interface Geo { w: number; h: number; shapes: Shape[] }
const geo = geoJson as unknown as { kr: Geo; krAreas: Record<string, Geo & { name: string }>; jp: Geo; jpAreas: Record<string, Geo & { name: string; ids: number[] }>; jpPref: Record<string, number> };

export const krArea = (slug: string) => geo.krAreas[slug];
export const jpArea = (key: string) => geo.jpAreas[key];
const areaOfPref = (id: number) => Object.entries(geo.jpAreas).find(([, a]) => a.ids.includes(id));
export const prefName = (id: number) => areaOfPref(id)?.[1].shapes.find((s) => s.id === id)?.name;
export const mapPaths = () => [...Object.keys(geo.krAreas).map((s) => `/map/kr/${s}`), ...Object.keys(geo.jpAreas).map((k) => `/map/jp-area/${k}`), ...[...new Set(Object.values(geo.jpPref))].map((i) => `/map/jp/${i}`)];

/** 그 시·도 지도에서 코스가 있는 시·군·구 */
function children(slug: string, regions: RegionLite[]) {
  const set = new Set(geo.krAreas[slug]?.shapes.map((s) => s.slug).filter((s): s is string => !!s));
  return regions.filter((r) => set.has(r.slug));
}
export const jpInPref = (id: number, regions: RegionLite[]) => regions.filter((r) => geo.jpPref[r.slug] === id);

function Svg(props: { map: Geo; label: string; href: (s: Shape) => string | null; title: (s: Shape) => string; size: number }) {
  // 누를 수 없는 도형을 먼저 그려 누를 수 있는 곳의 테두리가 위에 오게 한다
  const items = props.map.shapes.map((s) => ({ s, href: props.href(s) })).sort((a, b) => Number(!!a.href) - Number(!!b.href));
  return (
    <svg class="map" viewBox={`0 0 ${props.map.w} ${props.map.h}`} role="group" aria-label={props.label} style={`--fs:${Math.round((props.map.w / 600) * props.size)}px`}>
      {items.map(({ s, href }) =>
        href ? (
          <a href={href} class="on" aria-label={props.title(s)}>
            <title>{props.title(s)}</title>
            <path d={s.d} />
          </a>
        ) : (
          <g class="off">
            <title>{`${s.full ?? s.name} (아직 없음)`}</title>
            <path d={s.d} />
          </g>
        ),
      )}
      {items.map(({ s, href }) => (
        <text x={s.x} y={s.y} class={href ? "on" : "off"} aria-hidden="true">
          {s.name}
        </text>
      ))}
    </svg>
  );
}

const Legend = () => (
  <p class="legend">
    <span class="key on" aria-hidden="true"></span>누르면 코스가 열립니다
    <span class="key off" aria-hidden="true"></span>아직 없는 곳
  </p>
);

export function KrMap(props: { regions: RegionLite[] }) {
  const has = new Set(props.regions.map((r) => r.slug));
  return (
    <>
      <Legend />
      <Svg
        map={geo.kr}
        label="전국 지도"
        size={19}
        title={(s) => s.name}
        href={(s) => {
          const slug = s.slug as string;
          if (children(slug, props.regions).length) return `/map/kr/${slug}`;
          return has.has(slug) ? `/kr/${slug}` : null;
        }}
      />
    </>
  );
}

export function KrAreaMap(props: { slug: string; regions: RegionLite[] }) {
  const area = geo.krAreas[props.slug]!;
  const has = new Set(props.regions.map((r) => r.slug));
  const kids = children(props.slug, props.regions);
  return (
    <main>
      <h1>{area.name}</h1>
      <p class="sub">
        <a href="/">전국 지도로</a>
      </p>
      {has.has(props.slug) ? (
        <p>
          <a class="btn main" href={`/kr/${props.slug}`}>{area.name} 전체에서 코스 짜기</a>
        </p>
      ) : null}
      <Legend />
      <Svg map={area} label={`${area.name} 지도`} size={15} title={(s) => s.full ?? s.name} href={(s) => (s.slug && has.has(s.slug) ? `/kr/${s.slug}` : null)} />
      <ul class="chips">
        {kids.map((r) => (
          <li>
            <a href={`/kr/${r.slug}`}>{r.nameKo}</a>
          </li>
        ))}
      </ul>
    </main>
  );
}

const prefHref = (id: number, regions: RegionLite[]) => {
  const list = jpInPref(id, regions);
  if (!list.length) return null;
  return list.length === 1 ? `/jp/${list[0]!.slug}` : `/map/jp/${id}`;
};

export function JpMap(props: { regions: RegionLite[] }) {
  return (
    <>
      <Legend />
      <Svg
        map={geo.jp}
        label="일본 지도"
        size={22}
        title={(s) => s.name}
        href={(s) => (geo.jpAreas[s.slug!]!.ids.some((i) => prefHref(i, props.regions)) ? `/map/jp-area/${s.slug}` : null)}
      />
      <p class="note">지도에서 오키나와는 위치를 옮겨 그렸습니다.</p>
    </>
  );
}

export function JpAreaMap(props: { area: string; regions: RegionLite[] }) {
  const a = geo.jpAreas[props.area]!;
  return (
    <main>
      <h1>{a.name}</h1>
      <p class="sub">
        <a href="/jp">일본 지도로</a>
      </p>
      <Legend />
      <Svg map={a} label={`${a.name} 지도`} size={17} title={(s) => s.name} href={(s) => prefHref(s.id!, props.regions)} />
      <ul class="chips">
        {a.ids.flatMap((i) => jpInPref(i, props.regions)).map((r) => (
          <li>
            <a href={`/jp/${r.slug}`}>{r.label}</a>
          </li>
        ))}
      </ul>
    </main>
  );
}

export function JpPref(props: { id: number; regions: RegionLite[] }) {
  return (
    <main>
      <h1>{prefName(props.id)}</h1>
      <p class="sub">
        <a href="/jp">일본 지도로</a>
      </p>
      <ul class="chips">
        {jpInPref(props.id, props.regions).map((r) => (
          <li>
            <a href={`/jp/${r.slug}`}>
              {r.label}
              {r.nameJa ? <span lang="ja"> {r.nameJa}</span> : null}
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}

export const Credit = (props: { mode: "kr" | "jp" }) => (
  <p class="credit">
    {props.mode === "kr"
      ? "지도 경계: 통계청 SGIS(공공누리 제1유형), vuski/admdongkor(CC BY 4.0)를 단순화. 일부 먼 섬은 생략."
      : "지도 경계: 地球地図日本, dataofjapan/land를 단순화. 일부 먼 섬은 생략."}
  </p>
);
