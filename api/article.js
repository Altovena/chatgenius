const SITE = "https://www.chatgenius.pro";
const FEED = "https://realtyflow.chatgenius.pro/api/public/website-content";

function escapeHtml(value) {
  return String(value || "").replace(/[&<>"']/g, ch => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[ch]);
}

function safeArticleImage(value) {
  try {
    const url = new URL(String(value || ""));
    if (url.protocol !== "https:" || url.username || url.password || url.port) return "";
    const allowed = (["www.chatgenius.pro","chatgenius.pro"].includes(url.hostname) && /^(\/assets\/|\/spill\/)/.test(url.pathname))
      || (url.hostname === "ereapsfcsqtdmzosgnnn.supabase.co" && url.pathname.startsWith("/storage/v1/object/public/"));
    if (!allowed || !/\.(avif|webp|jpe?g|png|svg)$/i.test(url.pathname)) return "";
    const rasterCovers = {"/assets/demosites/cinematic-design-preview.svg":"/assets/editorial/cinematic-nettside.jpg","/assets/demosites/signal-design-preview.svg":"/assets/editorial/signal-synlighet.jpg","/assets/apps/olivia.svg":"/assets/editorial/olivia-arbeidsflyt.jpg"};
    return ["www.chatgenius.pro","chatgenius.pro"].includes(url.hostname) && Object.hasOwn(rasterCovers, url.pathname) ? SITE + rasterCovers[url.pathname] : url.href;
  } catch { return ""; }
}

function displayImageUrl(absoluteImage) {
  return absoluteImage.startsWith(SITE + "/") ? absoluteImage.slice(SITE.length) : absoluteImage;
}

function articleImageAlt(item) {
  const alt = Array.isArray(item.tags) && item.tags.find(tag => typeof tag === "string" && tag.startsWith("image-alt:"));
  return alt ? alt.slice(10).trim().slice(0, 180) : String(item.title || "Artikkelbilde").slice(0, 180);
}

function safeLinkHref(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (raw.startsWith("/")) {
    if (raw.startsWith("//") || raw.includes("\\")) return null;
    try { return new URL(raw, SITE).origin === SITE ? raw : null; } catch { return null; }
  }
  try {
    const url = new URL(raw, SITE);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function renderInlineMarkdown(value) {
  const raw = String(value || "");
  const re = /\[([^\]]+)\]\(([^)\s]+)\)/g;
  let html = "";
  let last = 0;
  let match;
  while ((match = re.exec(raw)) !== null) {
    html += escapeHtml(raw.slice(last, match.index));
    const href = safeLinkHref(match[2]);
    if (!href) {
      html += escapeHtml(match[0]);
    } else {
      let external = false;
      try {
        external = new URL(href, SITE).origin !== SITE;
      } catch {}
      html += '<a href="' + escapeHtml(href) + '"' +
        (external ? ' target="_blank" rel="noopener noreferrer"' : '') +
        '>' + escapeHtml(match[1]) + '</a>';
    }
    last = re.lastIndex;
  }
  html += escapeHtml(raw.slice(last));
  return html;
}

export function markdownToHtml(markdown, title = "") {
  const lines = String(markdown || "").split(/\r?\n/);
  const html = [];
  let list = [];
  let listType = "";
  let hasContent = false;
  function flushList() {
    if (!list.length) return;
    const tag = listType === "ol" ? "ol" : "ul";
    html.push("<" + tag + ">" + list.map(item => "<li>" + renderInlineMarkdown(item) + "</li>").join("") + "</" + tag + ">");
    list = [];
    listType = "";
  }
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { flushList(); continue; }
    const bullet = line.match(/^[-*]\s+(.+)/);
    const numbered = line.match(/^\d+[.)]\s+(.+)/);
    if (bullet || numbered) {
      const nextType = numbered ? "ol" : "ul";
      if (list.length && listType !== nextType) flushList();
      listType = nextType;
      list.push((bullet || numbered)[1]);
      hasContent = true;
      continue;
    }
    flushList();
    const heading = line.match(/^(#{1,6})\s+(.+)/);
    if (heading) {
      if (!hasContent && heading[1] === "#" && heading[2].trim() === title.trim()) { hasContent = true; continue; }
      hasContent = true;
      const level = Math.min(3, Math.max(2, heading[1].length));
      html.push("<h" + level + ">" + renderInlineMarkdown(heading[2]) + "</h" + level + ">");
    } else {
      hasContent = true;
      html.push("<p>" + renderInlineMarkdown(line) + "</p>");
    }
  }
  flushList();
  return html.join("\n");
}

export default async function handler(req, res) {
  let slug = typeof req.query?.slug === "string" ? req.query.slug : "";
  if (!slug) {
    try {
      const parsed = new URL(req.url || "/", SITE);
      slug = parsed.searchParams.get("slug") || parsed.pathname.split("/").filter(Boolean).pop() || "";
    } catch {}
  }
  if (!/^[a-z0-9][a-z0-9-]{0,99}$/.test(slug)) {
    res.status(404).send("Artikkel ikke funnet");
    return;
  }

  let article;
  try {
    const response = await fetch(
      FEED + "?brand=chatgenius&destination=artikler&slug=" + encodeURIComponent(slug),
      { headers: { Accept: "application/json" } }
    );
    if (!response.ok) throw new Error("Article feed unavailable");
    article = (await response.json()).item;
  } catch {
    res.setHeader("Cache-Control", "no-store");
    res.status(503).send("Artikkel er midlertidig utilgjengelig");
    return;
  }
  if (!article || article.slug !== slug) {
    res.status(404).send("Artikkel ikke funnet");
    return;
  }

  const title = String(article.title || "Artikkel");
  const description = String(article.summary || "Fagartikkel om AI og digitale arbeidsflyter fra ChatGenius.pro").slice(0, 250);
  const url = SITE + "/artikler/" + encodeURIComponent(slug);
  const image = safeArticleImage(article.image_url);
  const imageAlt = articleImageAlt(article);
  const isEditorial = Array.isArray(article.tags) && article.tags.includes("editorial:visual-sales-2027");
  const published = article.published_at || article.created_at || "";
  const modified = article.updated_at || article.published_at || article.created_at || "";
  const displayDate = published && Number.isFinite(Date.parse(published))
    ? new Intl.DateTimeFormat("nb-NO", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Oslo" }).format(new Date(published))
    : "";
  const schema = {
    "@context": "https://schema.org",
    "@type": "Article",
    "@id": url + "#article",
    headline: title,
    description,
    url,
    mainEntityOfPage: url,
    datePublished: article.published_at || undefined,
    dateModified: article.updated_at || article.published_at || undefined,
    image: image || undefined,
    author: isEditorial ? { "@type": "Organization", "@id": SITE + "/#organization", name: "ChatGenius.pro" } : { "@type": "Person", "@id": SITE + "/#freddy", name: "Freddy Bremseth", url: "https://www.freddybremseth.com/" },
    publisher: { "@type": "Organization", "@id": SITE + "/#organization", name: "ChatGenius.pro" }
  };
  const html = '<!doctype html><html lang="no"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>' + escapeHtml(title) + ' | ChatGenius.pro</title>' +
    '<meta name="description" content="' + escapeHtml(description) + '">' +
    '<link rel="canonical" href="' + escapeHtml(url) + '">' +
    '<meta property="og:type" content="article">' +
    '<meta property="og:url" content="' + escapeHtml(url) + '">' +
    '<meta property="og:title" content="' + escapeHtml(title) + '">' +
    '<meta property="og:description" content="' + escapeHtml(description) + '">' +
    (image ? '<meta property="og:image" content="' + escapeHtml(image) + '">' : '') +
    '<script type="application/ld+json">' + JSON.stringify(schema).replace(/</g, "\\u003c") + '</script>' +
    '<link rel="stylesheet" href="/assets/styles.css">' +
    '<link rel="stylesheet" href="/assets/design-2027.css">' +
    '<link rel="stylesheet" href="/artikler/styles.css">' +
    '</head><body class="design-2027 content-2027">' +
    '<header class="site-header"><a class="brand" href="/">ChatGenius.pro</a>' +
    '<nav class="site-nav" aria-label="Hovedmeny"><a href="/">Forside</a><a href="/artikler/">Artikler</a><a href="/demo/">Demoer</a><a href="/case/">Case</a><a href="/kom-i-gang/">Kom i gang</a></nav></header>' +
    '<main><section class="articles-shell"><article class="detail-panel article-detail">' +
    '<div class="detail-body"><a class="detail-back" href="/artikler/">← Tilbake til artikler</a>' +
    '<h1>' + escapeHtml(title) + '</h1>' +
    '<p class="article-meta">' + (displayDate ? escapeHtml(displayDate) + ' · ' : '') + (isEditorial ? 'ChatGenius.pro – redaksjonelt innhold' : 'Av <a href="https://www.freddybremseth.com/ai-og-salgsstrategi.html">Freddy Bremseth</a> · ChatGenius.pro') + '</p>' +
    (description ? '<p class="detail-summary">' + escapeHtml(description) + '</p>' : '') +
    (image ? '<img class="detail-cover" src="' + escapeHtml(displayImageUrl(image)) + '" alt="' + escapeHtml(imageAlt) + '" width="800" height="500" loading="eager" decoding="async">' : '') +
    '<div class="markdown">' + markdownToHtml(article.markdown, title) + '</div>' +
    '<section class="author-box" style="margin-top:2rem"><strong>Videre lesing</strong><p>Se også <a href="/ai-opplaering/">AI-opplæring</a>, <a href="/ai-automatisering/">AI-automatisering</a>, <a href="/ai-resepsjonist/">AI-resepsjonist</a> og <a href="/nettsider-med-ai/">nettsider med AI</a>.</p></section>' +
    '<section class="author-box" style="margin-top:1rem"><strong>Velg neste steg</strong><p><a href="/demo/">Se løsningene på 15 sekunder</a>, <a href="/case/">les faktiske case</a> eller <a href="/kom-i-gang/">velg demo, prøveside, opplæring eller samtale</a>.</p></section>' +
    '</div></article></section></main>' +
    '<script src="/assets/design-2027.js" defer></script>' +
    '<script src="/assets/search-discovery.js" defer></script></body></html>';

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "public, s-maxage=300, stale-while-revalidate=3600");
  res.status(200).send(html);
}
