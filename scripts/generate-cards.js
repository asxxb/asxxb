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

// GitHub's own state colors.
const STATUS = {
  Merged: { color: "#a371f7", order: 0 },
  Open: { color: "#3fb950", order: 1 },
  Closed: { color: "#f85149", order: 2 },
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

async function createCard(pr) {
  const { owner, repo, status, color } = pr;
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

  const textX = avX + avSize + 12; // 84
  const headerMaxWidth = W - 14 - textX; // 182
  const titleMaxWidth = W - 14 - textX; // 182

  const repoText = truncate(repo, headerMaxWidth, 15, true);
  const ownerText = truncate(owner, headerMaxWidth, 11, false);
  const titleText = truncate(cleanText(pr.title), titleMaxWidth, 12, false);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="${escapeXml(`${owner}/${repo} (${status}) PR #${pr.number}: ${pr.title}`)}">
  <title>${escapeXml(`${owner}/${repo} (${status}): ${pr.title}`)}</title>
  <style>
    text { font-family: ${FONT}; }
    .card { fill: #0d1117; stroke: #30363d; }
    .repo { fill: #f0f6fc; font-size: 15px; font-weight: 600; }
    .owner { fill: #8b949e; font-size: 11px; }
    .title { fill: #e6edf3; font-size: 12px; }
    .avfallback { fill: #21262d; }
    .initial { fill: #f0f6fc; font-size: 22px; font-weight: 600; }
    @media (prefers-color-scheme: light) {
      .card { fill: #ffffff; stroke: #d0d7de; }
      .repo, .initial { fill: #1f2328; }
      .owner { fill: #59636e; }
      .title { fill: #1f2328; }
      .avfallback { fill: #eaeef2; }
    }
  </style>

  <rect class="card" x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="12"/>

  ${avatarMarkup}

  <text x="${textX}" y="33" class="repo">${escapeXml(repoText)}</text>
  <text x="${textX}" y="49" class="owner">${escapeXml(ownerText)}</text>
  <text x="${textX}" y="69" class="title">${escapeXml(titleText)}</text>
</svg>`;

  // Stable filename → no pointless diffs when the order changes.
  const safe = s => s.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const filename = `${safe(owner)}__${safe(repo)}__${pr.number}.svg`;
  fs.writeFileSync(path.join(OUTPUT, filename), svg, "utf8");

  return {
    filename,
    image: `./${OUTPUT}/${filename}`,
    url: pr.url,
    alt: `${owner}/${repo} (${status}) PR #${pr.number}: ${pr.title}`,
  };
}

// ───────────── Main ─────────────
async function main() {
  if (!process.env.GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN is missing.");
  }

  fs.mkdirSync(OUTPUT, { recursive: true });

  const searchUrl = new URL(`${API}/search/issues`);
  searchUrl.searchParams.set("q", `author:${USER} type:pr is:public`);
  searchUrl.searchParams.set("sort", "updated");
  searchUrl.searchParams.set("order", "desc");
  searchUrl.searchParams.set("per_page", "100");

  const results = await get(searchUrl.toString());

  const candidates = results.items.filter(item => {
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

      return {
        owner,
        repo,
        number: item.number,
        title: item.title,
        url: item.html_url,
        status,
        color: STATUS[status].color,
        date,
        updated: d.updated_at,
        additions: d.additions ?? 0,
        deletions: d.deletions ?? 0,
        changedFiles: d.changed_files ?? 0,
      };
    })
  );

  // Merged first, then open, then closed; newest first within each group.
  prs.sort((a, b) =>
    STATUS[a.status].order - STATUS[b.status].order ||
    new Date(b.updated) - new Date(a.updated)
  );

  const counts = { Merged: 0, Open: 0, Closed: 0 };
  for (const pr of prs) counts[pr.status]++;

  const shown = prs.slice(0, MAX_CARDS);
  const cards = [];
  for (const pr of shown) cards.push(await createCard(pr));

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

  const footer = prs.length > shown.length
    ? `<sub>Showing ${shown.length} of ${prs.length} public pull requests · <a href="${allLink}">see all</a> · updated automatically</sub>`
    : `<sub>Showing ${shown.length} public pull requests · updated automatically</sub>`;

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
