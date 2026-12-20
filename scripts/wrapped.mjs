import { mkdir, writeFile } from "node:fs/promises";

const CONFIG = {
  username: process.env.GH_USER || "gedeyogesvara-eng",
  displayName: "Yogesvara",
  tagline: "Full Stack & Back-end Developer · Telkom University Purwokerto",
  year: Number(process.env.WRAPPED_YEAR) || new Date().getUTCFullYear(),
  outDir: "cards",
};

const C = {
  bg: "#0E0E11",
  white: "#FFFFFF",
  muted: "#A1A1AA",
  lime: "#D7F94A",
  limeDark: "#A8C22F",
  pink: "#FF7AB8",
  lavender: "#C9B8FF",
  orange: "#FF6B2C",
  blue: "#2F2BFF",
  ink: "#111111",
};
const SANS = "'Segoe UI', 'Helvetica Neue', Helvetica, Arial, sans-serif";
const MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";
const MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[c]);
const fmt = (n) => n.toLocaleString("en-US");

async function fetchData() {
  if (process.env.MOCK) return mockData();
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Set GH_TOKEN (a GitHub token) or run with MOCK=1");

  const from = `${CONFIG.year}-01-01T00:00:00Z`;
  const yearEnd = new Date(`${CONFIG.year}-12-31T23:59:59Z`);
  const to = new Date(Math.min(Date.now(), yearEnd.getTime())).toISOString();

  const query = `query($login:String!,$from:DateTime!,$to:DateTime!){
    user(login:$login){
      contributionsCollection(from:$from,to:$to){
        contributionCalendar{ totalContributions weeks{ contributionDays{ date contributionCount } } }
      }
      repositories(first:100,ownerAffiliations:OWNER,privacy:PUBLIC,isFork:false,orderBy:{field:STARGAZERS,direction:DESC}){
        totalCount
        nodes{ stargazerCount languages(first:10,orderBy:{field:SIZE,direction:DESC}){ edges{ size node{ name color } } } }
      }
    }
  }`;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "Content-Type": "application/json", "User-Agent": "github-wrapped-readme" },
    body: JSON.stringify({ query, variables: { login: CONFIG.username, from, to } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors || json, null, 2));
  return json.data.user;
}

function computeStats(user) {
  const cal = user.contributionsCollection.contributionCalendar;
  const days = cal.weeks
    .flatMap((w) => w.contributionDays)
    .filter((d) => d.date.startsWith(String(CONFIG.year)))
    .sort((a, b) => a.date.localeCompare(b.date));

  const monthly = Array(12).fill(0);
  const weekday = Array(7).fill(0);
  let longest = 0, run = 0;
  for (const d of days) {
    const dt = new Date(`${d.date}T00:00:00Z`);
    monthly[dt.getUTCMonth()] += d.contributionCount;
    weekday[dt.getUTCDay()] += d.contributionCount;
    run = d.contributionCount > 0 ? run + 1 : 0;
    longest = Math.max(longest, run);
  }

  let current = 0;
  let i = days.length - 1;
  if (i >= 0 && days[i].contributionCount === 0) i--;
  for (; i >= 0 && days[i].contributionCount > 0; i--) current++;

  const argmax = (arr) => arr.reduce((best, v, idx) => (v > arr[best] ? idx : best), 0);
  const bestMonth = argmax(monthly);
  const bestDay = argmax(weekday);

  const langs = new Map();
  let stars = 0;
  for (const repo of user.repositories.nodes) {
    stars += repo.stargazerCount;
    for (const e of repo.languages.edges) {
      const cur = langs.get(e.node.name) || { name: e.node.name, color: e.node.color || "#888888", size: 0 };
      cur.size += e.size;
      langs.set(e.node.name, cur);
    }
  }
  const langList = [...langs.values()].sort((a, b) => b.size - a.size);
  const langTotal = langList.reduce((s, l) => s + l.size, 0) || 1;
  const topLangs = langList.slice(0, 5).map((l) => ({ ...l, pct: (l.size / langTotal) * 100 }));

  return {
    total: cal.totalContributions,
    monthly,
    longest,
    current,
    bestMonth: { name: MONTHS[bestMonth], count: monthly[bestMonth], has: monthly[bestMonth] > 0 },
    bestDay: { name: DAYS[bestDay], count: weekday[bestDay], has: weekday[bestDay] > 0 },
    stars,
    repoCount: user.repositories.totalCount,
    topLangs,
  };
}

const sparkle = (cx, cy, r, fill) =>
  `<path d="M${cx} ${cy - r} C${cx + r * 0.12} ${cy - r * 0.12} ${cx + r * 0.12} ${cy - r * 0.12} ${cx + r} ${cy} C${cx + r * 0.12} ${cy + r * 0.12} ${cx + r * 0.12} ${cy + r * 0.12} ${cx} ${cy + r} C${cx - r * 0.12} ${cy + r * 0.12} ${cx - r * 0.12} ${cy + r * 0.12} ${cx - r} ${cy} C${cx - r * 0.12} ${cy - r * 0.12} ${cx - r * 0.12} ${cy - r * 0.12} ${cx} ${cy - r}Z" fill="${fill}"/>`;

const label = (x, y, text, fill) =>
  `<text x="${x}" y="${y}" font-family="${MONO}" font-size="12" font-weight="700" letter-spacing="1.5" fill="${fill}">${esc(text.toUpperCase())}</text>`;

const fitSize = (text, maxWidth, maxSize) => Math.min(maxSize, Math.floor(maxWidth / (String(text).length * 0.6)));

const anim = `<style>
  .t{animation:up .7s cubic-bezier(.2,.8,.2,1) both}
  .d1{animation-delay:.05s}.d2{animation-delay:.15s}.d3{animation-delay:.25s}.d4{animation-delay:.35s}.d5{animation-delay:.45s}.d6{animation-delay:.55s}
  @keyframes up{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
  .spin{transform-origin:center;transform-box:fill-box;animation:spin 6s ease-in-out infinite}
  @keyframes spin{0%,100%{transform:rotate(0) scale(1)}50%{transform:rotate(90deg) scale(1.15)}}
</style>`;

function headerSvg(s) {
  const W = 840, H = 320;
  const bars = [0, 1, 2, 3, 4]
    .map((i) => `<rect x="${32 + i * 156}" y="24" width="148" height="4" rx="2" fill="${i === 0 ? C.white : "#3F3F46"}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(CONFIG.displayName)}'s ${CONFIG.year} GitHub Wrapped">
${anim}
<rect width="${W}" height="${H}" rx="24" fill="${C.bg}"/>
${bars}
<g class="t d1">${label(36, 72, `GitHub Wrapped · @${CONFIG.username}`, C.lime)}</g>
<g class="t d2" font-family="${SANS}" font-weight="900" font-size="66" letter-spacing="-2">
  <text x="32" y="140" fill="${C.white}">${esc(CONFIG.displayName)}’s</text>
  <text x="32" y="206" fill="${C.lime}">${CONFIG.year}</text>
  <text x="32" y="272" fill="${C.white}">Wrapped</text>
</g>
<g class="t d3"><text x="36" y="300" font-family="${SANS}" font-size="15" font-weight="600" fill="${C.muted}">${esc(CONFIG.tagline)}</text></g>
<g class="t d4">
  <circle cx="690" cy="128" r="84" fill="${C.lime}"/>
  <rect x="560" y="150" width="96" height="96" rx="14" fill="${C.blue}" transform="rotate(-14 608 198)"/>
  <path d="M700 300 L700 220 A80 80 0 0 1 780 300 Z" fill="${C.pink}" transform="rotate(-90 740 260)"/>
  <g class="spin">${sparkle(756, 214, 22, C.white)}</g>
</g>
</svg>`;
}

function statsSvg(s) {
  const W = 840, P = 20, GAP = 16;
  const H = 668;
  const out = [];

  const cW = 500, cH = 210, cx = P, cy = P;
  const maxM = Math.max(...s.monthly, 1);
  const bestIdx = s.monthly.indexOf(Math.max(...s.monthly));
  const barW = 26, barGap = 10, chartX = cx + 26, chartBase = cy + cH - 34;
  const monthBars = s.monthly
    .map((v, i) => {
      const h = v === 0 ? 4 : Math.max(6, (v / maxM) * 58);
      const x = chartX + i * (barW + barGap);
      const isBest = i === bestIdx && v > 0;
      return `<rect x="${x}" y="${chartBase - h}" width="${barW}" height="${h}" rx="4" fill="${isBest ? C.ink : C.limeDark}"/>
<text x="${x + barW / 2}" y="${chartBase + 18}" text-anchor="middle" font-family="${MONO}" font-size="11" fill="${C.ink}" opacity=".6">${MONTHS[i][0]}</text>`;
    })
    .join("");
  out.push(`<g class="t d1">
<rect x="${cx}" y="${cy}" width="${cW}" height="${cH}" rx="20" fill="${C.lime}"/>
${label(cx + 24, cy + 34, "Contributions", C.ink)}
<text x="${cx + 22}" y="${cy + 108}" font-family="${SANS}" font-size="${fitSize(fmt(s.total), 300, 80)}" font-weight="900" letter-spacing="-3" fill="${C.ink}">${fmt(s.total)}</text>
${monthBars}
</g>`);

  const sx = cx + cW + GAP, sW = W - P - sx;
  out.push(`<g class="t d2">
<rect x="${sx}" y="${cy}" width="${sW}" height="${cH}" rx="20" fill="${C.pink}"/>
${label(sx + 24, cy + 34, "Longest streak", C.ink)}
<text x="${sx + 22}" y="${cy + 122}" font-family="${SANS}" font-size="88" font-weight="900" letter-spacing="-3" fill="${C.ink}">${s.longest}</text>
<text x="${sx + 24}" y="${cy + 154}" font-family="${SANS}" font-size="19" font-weight="700" fill="${C.ink}">day${s.longest === 1 ? "" : "s"} in a row</text>
${label(sx + 24, cy + cH - 24, `Current streak: ${s.current} day${s.current === 1 ? "" : "s"}`, "#5A1F3D")}
</g>`);

  const r2y = cy + cH + GAP, r2H = 180;
  const tW = (W - 2 * P - 2 * GAP) / 3;
  const tiles = [
    { fill: C.lavender, lab: "Best month", big: s.bestMonth.has ? s.bestMonth.name : "—", sub: `${fmt(s.bestMonth.count)} contributions`, ink: C.ink },
    { fill: C.orange, lab: "Best day", big: s.bestDay.has ? s.bestDay.name : "—", sub: `${fmt(s.bestDay.count)} contributions`, ink: C.ink },
    { fill: C.blue, lab: "Stars", big: fmt(s.stars), sub: `across ${s.repoCount} public repos`, ink: C.white, star: true },
  ];
  tiles.forEach((t, i) => {
    const x = P + i * (tW + GAP);
    out.push(`<g class="t d${i + 3}">
<rect x="${x}" y="${r2y}" width="${tW}" height="${r2H}" rx="20" fill="${t.fill}"/>
${label(x + 22, r2y + 32, t.lab, t.ink)}
<text x="${x + 20}" y="${r2y + 118}" font-family="${SANS}" font-size="${fitSize(t.big, tW - 40, 70)}" font-weight="900" letter-spacing="-2" fill="${t.ink}">${esc(t.big)}</text>
${label(x + 22, r2y + r2H - 22, t.sub, t.ink)}
${t.star ? `<g class="spin">${sparkle(x + tW - 34, r2y + 36, 16, C.white)}</g>` : ""}
</g>`);
  });

  const ly = r2y + r2H + GAP, lW = W - 2 * P, lH = H - P - ly;
  let langBlock = "";
  if (s.topLangs.length) {
    let bx = P + 24;
    const barTotalW = lW - 48;
    const segs = s.topLangs
      .map((l, i) => {
        const w = Math.max(3, (l.pct / s.topLangs.reduce((a, b) => a + b.pct, 0)) * barTotalW);
        const seg = `<rect x="${bx}" y="${ly + 108}" width="${w}" height="18" fill="${l.color}"/>`;
        bx += w;
        return seg;
      })
      .join("");
    const legend = s.topLangs
      .map((l, i) => {
        const x = P + 24 + i * ((lW - 48) / 5);
        return `<circle cx="${x + 6}" cy="${ly + 158}" r="6" fill="${l.color}"/>
<text x="${x + 18}" y="${ly + 163}" font-family="${SANS}" font-size="14" font-weight="700" fill="${C.white}">${esc(l.name)}</text>
<text x="${x + 18}" y="${ly + 181}" font-family="${MONO}" font-size="12" fill="${C.muted}">${l.pct.toFixed(1)}%</text>`;
      })
      .join("");
    langBlock = `<clipPath id="lb"><rect x="${P + 24}" y="${ly + 108}" width="${lW - 48}" height="18" rx="9"/></clipPath>
<g clip-path="url(#lb)">${segs}</g>${legend}
<text x="${W - P - 24}" y="${ly + 84}" text-anchor="end" font-family="${SANS}" font-size="30" font-weight="900" letter-spacing="-1" fill="${s.topLangs[0].color}">${esc(s.topLangs[0].name)}</text>`;
  } else {
    langBlock = `<text x="${P + 24}" y="${ly + 110}" font-family="${SANS}" font-size="16" fill="${C.muted}">No public code yet.</text>`;
  }
  out.push(`<g class="t d6">
<rect x="${P}" y="${ly}" width="${lW}" height="${lH}" rx="20" fill="#1A1A1F"/>
${label(P + 24, ly + 34, "Top languages", C.lime)}
<text x="${P + 24}" y="${ly + 84}" font-family="${SANS}" font-size="30" font-weight="900" letter-spacing="-1" fill="${C.white}">Mostly writing</text>
${langBlock}
</g>`);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="GitHub stats for ${CONFIG.year}: ${s.total} contributions, longest streak ${s.longest} days">
${anim}
<rect width="${W}" height="${H}" rx="24" fill="${C.bg}"/>
${out.join("\n")}
</svg>`;
}

function mockData() {
  const weeks = [];
  let week = [];
  const start = new Date(Date.UTC(CONFIG.year, 0, 1));
  for (let d = new Date(start); d.getUTCFullYear() === CONFIG.year; d.setUTCDate(d.getUTCDate() + 1)) {
    const m = d.getUTCMonth();
    const base = [1, 2, 3, 2, 1, 2, 3, 4, 6, 9, 12, 8][m];
    const count = Math.random() < 0.55 ? Math.floor(Math.random() * base) : 0;
    week.push({ date: d.toISOString().slice(0, 10), contributionCount: count });
    if (week.length === 7) { weeks.push({ contributionDays: week }); week = []; }
  }
  if (week.length) weeks.push({ contributionDays: week });
  const total = weeks.flatMap((w) => w.contributionDays).reduce((s, d) => s + d.contributionCount, 0);
  const lang = (name, color, size) => ({ size, node: { name, color } });
  return {
    contributionsCollection: { contributionCalendar: { totalContributions: total, weeks } },
    repositories: {
      totalCount: 14,
      nodes: [
        { stargazerCount: 3, languages: { edges: [lang("TypeScript", "#3178c6", 52000), lang("CSS", "#663399", 9000)] } },
        { stargazerCount: 1, languages: { edges: [lang("C++", "#f34b7d", 30000)] } },
        { stargazerCount: 0, languages: { edges: [lang("Go", "#00ADD8", 18000), lang("JavaScript", "#f1e05a", 7000)] } },
      ],
    },
  };
}

const user = await fetchData();
const stats = computeStats(user);
await mkdir(CONFIG.outDir, { recursive: true });
await writeFile(`${CONFIG.outDir}/wrapped-header.svg`, headerSvg(stats));
await writeFile(`${CONFIG.outDir}/wrapped-stats.svg`, statsSvg(stats));
console.log(`Wrapped ${CONFIG.year} for @${CONFIG.username}:`, { total: stats.total, longest: stats.longest, current: stats.current, bestMonth: stats.bestMonth.name, bestDay: stats.bestDay.name, stars: stats.stars });
