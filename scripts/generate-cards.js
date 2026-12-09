const fs = require("node:fs");
const path = require("node:path");

// ───────────── Config ─────────────
const USER = "asxxb";

// Repos to hide completely ("owner/repo").
const EXCLUDED_REPOS = new Set([
  "Thegiantsaint/hackrealm",
  "asxxb/pysong",
  "asxxb/yt-dlp",
  "TanbirRamim/open-source-radar",
  "The-last-signal-project/The-last-signal-"
].map(r => r.toLowerCase()));

// PRs into your own repos/forks (e.g. asxxb/leveldb) are usually duplicates
// of the upstream PR. Set to true if you want them shown anyway.
const INCLUDE_OWN_REPOS = false;

// Max cards shown (keep it a multiple of COLUMNS).
const MAX_CARDS = 36;
const COLUMNS = 3;
const SHOW_STATUSES = ["Merged", "Open", "Closed"];
const FEATURED_OWNERS = ["NVIDIA", "microsoft", "freeCodeCamp", "gql-go"];

const API = "https://api.github.com";
const OUTPUT = "assets/contributions";
const README = "README.md";
const START = "<!-- CONTRIBUTIONS:START -->";
const END = "<!-- CONTRIBUTIONS:END -->";

const headers = {
  Accept: "application/vnd.github+json",
  Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
  "X-GitHub-Api-Version": "2022-11-28",
};

// GitHub's own state colors & Octicon paths (16x16 viewBox).
const STATUS = {
  Merged: {
    color: "#a371f7",
    lightColor: "#8250df",
    order: 0,
    query: "merged",
    iconPath: "M5.45 5.154A4.25 4.25 0 0 0 9.25 7.5h1.378a2.251 2.251 0 1 1 0 1.5H9.25A5.734 5.734 0 0 1 5 7.123v3.505a2.25 2.25 0 1 1-1.5 0V5.372a2.25 2.25 0 1 1 1.95-.218ZM4.25 13.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5Zm8.5-4.5a.75.75 0 1 0 0-1.5.75.75 0 0 0 0 1.5ZM5 3.25a.75.75 0 1 0 0 .005V3.25Z",
  },
  Open: {
    color: "#3fb950",
    lightColor: "#1a7f37",
    order: 1,
    query: "open",
    iconPath: "M1.5 3.25a2.25 2.25 0 1 1 3 2.122v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.25 2.25 0 0 1 1.5 3.25Zm5.677-.177L9.573.677A.25.25 0 0 1 10 .854V2.5h1A2.5 2.5 0 0 1 13.5 5v5.628a2.251 2.251 0 1 1-1.5 0V5a1 1 0 0 0-1-1h-1v1.646a.25.25 0 0 1-.427.177L7.177 3.427a.25.25 0 0 1 0-.354ZM3.75 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm8.25.75a.75.75 0 1 0 1.5 0 .75.75 0 0 0-1.5 0Z",
  },
  Closed: {
    color: "#6e7681",
    lightColor: "#6e7781",
    order: 2,
    query: "closed+is%3Aunmerged",
    iconPath: "M3.25 1A2.25 2.25 0 0 1 4 5.372v5.256a2.251 2.251 0 1 1-1.5 0V5.372A2.251 2.251 0 0 1 3.25 1Zm9.5 14a2.25 2.25 0 1 1 0-4.5 2.25 2.25 0 0 1 0 4.5Zm0-3a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5ZM3.25 2.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm0 9.5a.75.75 0 1 0 0 1.5.75.75 0 0 0 0-1.5Zm9.5-7.75v3.25a.75.75 0 0 1-1.5 0V4.25a.75.75 0 0 1 1.5 0Zm-1.53 3.97a.75.75 0 0 1 1.06 0l1.22 1.22 1.22-1.22a.749.749 0 0 1 1.275.326.749.749 0 0 1-.215.734L14.56 10.5l1.22 1.22a.749.749 0 0 1-.326 1.275.749.749 0 0 1-.734-.215L13.5 11.56l-1.22 1.22a.749.749 0 0 1-.326-.734.749.749 0 0 1 .215-.326l1.22-1.22-1.22-1.22a.75.75 0 0 1 0-1.06Z",
  },
};

// ───────────── Helpers ─────────────
async function get(url) {
  const response = await fetch(url, { headers });
  if (!response.ok) {
    throw new Error(`GitHub API error ${response.status}: ${url}`);
  }
  return response.json();
}

function escapeXml(value = "") {
  return String(value).replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;",
  })[char]);
}

function cleanText(value = "") {
  return String(value)
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/[`*_>#~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Truncate a single line to fit within `maxWidthPx` using estimated glyph widths.
function truncate(text, maxWidthPx, fontSize, isBold = false) {
  const charWidth = fontSize * (isBold ? 0.6 : 0.55);
  const maxChars = Math.floor(maxWidthPx / charWidth);
  if (text.length <= maxChars) return text;
  if (maxChars <= 3) return "...";
  return text.slice(0, maxChars - 3).trimEnd() + "...";
}

const avatarCache = new Map();

function getAvatarDataUri(owner) {
  if (!avatarCache.has(owner)) {
    avatarCache.set(owner, (async () => {
      try {
        const response = await fetch(
          `https://github.com/${encodeURIComponent(owner)}.png?size=80`
        );
        if (!response.ok) return null;

        const contentType = response.headers.get("content-type") || "";
        if (!contentType.startsWith("image/")) return null;

        const bytes = Buffer.from(await response.arrayBuffer());
        if (bytes.length > 200_000) return null;

        return `data:${contentType};base64,${bytes.toString("base64")}`;
      } catch {
        return null;
      }
    })());
  }
  return avatarCache.get(owner);
}

// ───────────── Card ─────────────
const W = 280;
const H = 92;
const FONT = `-apple-system, BlinkMacSystemFont, "Segoe UI", "Noto Sans", Helvetica, Arial, sans-serif`;

async function createCard(group) {
  const { owner, repo, status, prs: groupPrs, latest } = group;
  const count = groupPrs.length;
  const st = STATUS[status];
  const isClosed = status === "Closed";
  const avatar = await getAvatarDataUri(owner);

  const avSize = 56;
  const avX = 16;
  const avY = (H - avSize) / 2;

  const avatarMarkup = avatar
    ? `<clipPath id="av"><rect x="${avX}" y="${avY}" width="${avSize}" height="${avSize}" rx="12"/></clipPath>
  <image href="${avatar}" x="${avX}" y="${avY}" width="${avSize}" height="${avSize}"
    clip-path="url(#av)" preserveAspectRatio="xMidYMid slice"/>`
    : `<rect x="${avX}" y="${avY}" width="${avSize}" height="${avSize}" rx="12" class="avfallback"/>
  <text x="${avX + avSize / 2}" y="${avY + avSize / 2}" dominant-baseline="central" text-anchor="middle" class="initial">${escapeXml(owner[0].toUpperCase())}</text>`;

  const iconSize = 18;
  const iconX = W - 14 - iconSize;
  const iconY = 14;

  let pillMarkup = "";
  let headerRightLimit = iconX - 8;

  if (count > 1) {
    const pillLabel = `x${count}`;
    const pillW = Math.max(24, Math.round(pillLabel.length * 6.5 + 12));
    const pillX = iconX - 6 - pillW;
    headerRightLimit = pillX - 8;
    pillMarkup = `<rect x="${pillX}" y="${iconY}" width="${pillW}" height="18" rx="9" class="count-pill"/>
    <text x="${pillX + pillW / 2}" y="${iconY + 9}" dominant-baseline="central" text-anchor="middle" class="count-text">${pillLabel}</text>`;
  }

  const textX = avX + avSize + 12; // 84
  const headerMaxWidth = headerRightLimit - textX;
  const titleMaxWidth = W - 14 - textX; // 182

  const ownerText = truncate(owner, headerMaxWidth, 15, true);
  const repoText = truncate(repo, headerMaxWidth, 11, false);
  const titleText = truncate(cleanText(latest.title), titleMaxWidth, 12, false);

  const alt = count === 1
    ? `${owner}/${repo} (${status}): PR #${latest.number} - ${latest.title}`
    : `${owner}/${repo}: ${count} ${status.toLowerCase()} PRs, latest: ${latest.title}`;

  const url = count === 1
    ? latest.url
    : `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?q=is%3Apr+author%3A${encodeURIComponent(USER)}+is%3A${st.query}`;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(alt)}">
  <title>${escapeXml(alt)}</title>
  <style>
    text { font-family: ${FONT}; }
    .card { fill: #0d1117; }
    .card-tint { fill: ${st.color}; stroke: ${st.color}; }
    .owner { fill: ${isClosed ? "#8b949e" : "#f0f6fc"}; font-size: 15px; font-weight: 600; }
    .repo { fill: #8b949e; font-size: 11px; }
    .title { fill: ${isClosed ? "#8b949e" : "#e6edf3"}; font-size: 12px; }
    .status-icon { fill: ${st.color}; }
    .count-pill { fill: ${st.color}; fill-opacity: 0.15; stroke: ${st.color}; stroke-opacity: 0.4; }
    .count-text { fill: ${st.color}; font-size: 10px; font-weight: 600; }
    .avfallback { fill: #21262d; }
    .initial { fill: #f0f6fc; font-size: 22px; font-weight: 600; }
    @media (prefers-color-scheme: light) {
      .card { fill: #ffffff; }
      .card-tint { fill: ${st.lightColor}; stroke: ${st.lightColor}; }
      .owner { fill: ${isClosed ? "#6e7781" : "#1f2328"}; }
      .repo { fill: #59636e; }
      .title { fill: ${isClosed ? "#6e7781" : "#1f2328"}; }
      .status-icon { fill: ${st.lightColor}; }
      .count-pill { fill: ${st.lightColor}; stroke: ${st.lightColor}; }
      .count-text { fill: ${st.lightColor}; }
      .initial { fill: #1f2328; }
      .avfallback { fill: #eaeef2; }
    }
  </style>

  <rect class="card" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12"/>
  <rect class="card-tint" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12" fill-opacity="0.06" stroke-opacity="0.5"/>

  <g${isClosed ? ' opacity="0.7"' : ""}>
    ${avatarMarkup}

    <text x="${textX}" y="33" class="owner">${escapeXml(ownerText)}</text>
    <text x="${textX}" y="49" class="repo">${escapeXml(repoText)}</text>
    <text x="${textX}" y="69" class="title">${escapeXml(titleText)}</text>

    ${pillMarkup}
    <svg x="${iconX}" y="${iconY}" width="${iconSize}" height="${iconSize}" viewBox="0 0 16 16" class="status-icon">
      <path d="${st.iconPath}"/>
    </svg>
  </g>
</svg>`;

  // Stable filename → no pointless diffs when the order changes.
  const safe = s => s.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const filename = `${safe(owner)}__${safe(repo)}__${status.toLowerCase()}.svg`;
  fs.writeFileSync(path.join(OUTPUT, filename), svg, "utf8");

  return {
    filename,
    image: `./${OUTPUT}/${filename}`,
    url,
    alt,
  };
}

// ───────────── Main ─────────────
async function main() {
  if (!process.env.GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN is missing.");
  }

  fs.mkdirSync(OUTPUT, { recursive: true });

  const allItems = [];
  const seenIds = new Set();

  for (let page = 1; page <= 10; page++) {
    const searchUrl = new URL(`${API}/search/issues`);
    searchUrl.searchParams.set("q", `author:${USER} type:pr is:public`);
    searchUrl.searchParams.set("sort", "updated");
    searchUrl.searchParams.set("order", "desc");
    searchUrl.searchParams.set("per_page", "100");
    searchUrl.searchParams.set("page", String(page));

    const results = await get(searchUrl.toString());
    for (const item of results.items) {
      if (!seenIds.has(item.id)) {
        seenIds.add(item.id);
        allItems.push(item);
      }
    }

    if (results.items.length < 100 || page * 100 >= Math.min(results.total_count, 1000)) {
      break;
    }
  }

  const candidates = allItems.filter(item => {
    const [owner, repo] = item.repository_url.split("/").slice(-2);
    const full = `${owner}/${repo}`.toLowerCase();

    if (EXCLUDED_REPOS.has(full)) return false;
    if (!INCLUDE_OWN_REPOS && owner.toLowerCase() === USER.toLowerCase()) {
      return false;
    }
    return true;
  });

  // Fetch details (state, additions, deletions, files) in parallel.
  const prs = await Promise.all(
    candidates.map(async item => {
      const [owner, repo] = item.repository_url.split("/").slice(-2);
      const d = await get(`${item.repository_url}/pulls/${item.number}`);

      const status = d.merged_at ? "Merged" : d.state === "open" ? "Open" : "Closed";
      const date = d.merged_at || d.closed_at || d.created_at;
      const sortDate = d.merged_at || d.closed_at || d.updated_at;

      return {
        owner,
        repo,
        number: item.number,
        title: item.title,
        url: item.html_url,
        status,
        color: STATUS[status].color,
        date,
        sortDate,
        updated: d.updated_at,
        additions: d.additions ?? 0,
        deletions: d.deletions ?? 0,
        changedFiles: d.changed_files ?? 0,
      };
    })
  );

  const counts = { Merged: 0, Open: 0, Closed: 0 };
  for (const pr of prs) counts[pr.status]++;

  // Group by owner/repo and status (case-insensitive), keeping newest PR first.
  const allowedStatuses = new Set(SHOW_STATUSES.map(s => s.toLowerCase()));
  const groupMap = new Map();
  for (const pr of prs) {
    if (!allowedStatuses.has(pr.status.toLowerCase())) continue;
    const key = `${pr.owner.toLowerCase()}/${pr.repo.toLowerCase()}__${pr.status.toLowerCase()}`;
    if (!groupMap.has(key)) {
      groupMap.set(key, {
        owner: pr.owner,
        repo: pr.repo,
        status: pr.status,
        prs: [],
      });
    }
    groupMap.get(key).prs.push(pr);
  }

  const groups = Array.from(groupMap.values());
  for (const g of groups) {
    g.prs.sort((a, b) => new Date(b.sortDate) - new Date(a.sortDate));
    g.latest = g.prs[0];
  }

  // Merged first, then open, then closed; featured owners pinned inside each status, newest first.
  const featured = new Set(FEATURED_OWNERS.map(o => o.toLowerCase()));
  groups.sort((a, b) => {
    const statusDiff = STATUS[a.status].order - STATUS[b.status].order;
    if (statusDiff !== 0) return statusDiff;
    const aFeat = featured.has(a.owner.toLowerCase()) ? 0 : 1;
    const bFeat = featured.has(b.owner.toLowerCase()) ? 0 : 1;
    if (aFeat !== bFeat) return aFeat - bFeat;
    return new Date(b.latest.sortDate) - new Date(a.latest.sortDate);
  });

  const shown = groups.slice(0, MAX_CARDS);
  const cards = [];
  for (const group of shown) cards.push(await createCard(group));

  // Remove SVGs that are no longer used.
  const keep = new Set(cards.map(c => c.filename));
  for (const file of fs.readdirSync(OUTPUT)) {
    if (file.endsWith(".svg") && !keep.has(file)) {
      fs.unlinkSync(path.join(OUTPUT, file));
    }
  }

  // HTML table with no header row (Markdown tables force a header).
  const cellWidth = Math.floor(100 / COLUMNS);
  const rows = [];
  for (let i = 0; i < cards.length; i += COLUMNS) {
    const cells = cards.slice(i, i + COLUMNS).map(card =>
      `<td width="${cellWidth}%" align="center"><a href="${escapeXml(card.url)}"><img src="${escapeXml(card.image)}" alt="${escapeXml(card.alt)}" width="100%" /></a></td>`
    );
    while (cells.length < COLUMNS) cells.push(`<td width="${cellWidth}%"></td>`);
    rows.push(`<tr>${cells.join("")}</tr>`);
  }

  const summaryLine = [
    counts.Merged && `${counts.Merged} merged`,
    counts.Open && `${counts.Open} open`,
    counts.Closed && `${counts.Closed} closed`,
  ].filter(Boolean).join(" · ");

  const allLink = `https://github.com/search?q=${encodeURIComponent(`author:${USER} type:pr is:public`)}&type=pullrequests`;
  const coveredCount = shown.reduce((sum, g) => sum + g.prs.length, 0);

  const footer = `<sub>Showing ${cards.length} cards covering ${coveredCount} of ${prs.length} public pull requests · <a href="${allLink}">see all</a> · updated automatically</sub>`;

  const section = cards.length
    ? [
        START,
        "## Open-source contributions",
        "",
        `**${summaryLine}**`,
        "",
        "<table>",
        ...rows,
        "</table>",
        "",
        footer,
        END,
      ].join("\n")
    : [START, "## Open-source contributions", "", "No eligible public pull requests were found.", END].join("\n");

  // Replace only the generated section of README.md.
  const readme = fs.readFileSync(README, "utf8");
  const startIndex = readme.indexOf(START);
  const endIndex = readme.indexOf(END);

  if (startIndex === -1 || endIndex === -1 || endIndex < startIndex) {
    throw new Error("README.md must contain both contribution markers.");
  }

  const updated =
    readme.slice(0, startIndex) + section + readme.slice(endIndex + END.length);

  fs.writeFileSync(README, updated, "utf8");
  console.log(`Generated ${cards.length} contribution cards (${prs.length} eligible PRs).`);
}

main().catch(error => {
  console.error(error);
  process.exit(1);
});
