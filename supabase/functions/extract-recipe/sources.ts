// Reads the text behind a shared link: TikTok captions, YouTube descriptions,
// Instagram captions (when Instagram allows it) and recipe websites.
// No Deno-only APIs here, so it can be tested with Node too.

export type Platform = "tiktok" | "instagram" | "youtube" | "website" | "other";

export interface SourceInfo {
  platform: Platform;
  url: string;
  title?: string;
  author?: string;
  thumbnail?: string;
  /** Caption, description or page text that may contain the recipe. */
  text: string;
  /** A schema.org Recipe found on the page, if any. */
  structuredRecipe?: unknown;
  warnings: string[];
}

const BROWSER_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
// TikTok sends phones to a mobile page that its caption service doesn't accept,
// so TikTok links are resolved as a desktop browser.
const DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";
const MAX_BYTES = 3_000_000;

export function detectPlatform(url: string): Platform {
  let host: string;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "other";
  }
  if (host.endsWith("tiktok.com")) return "tiktok";
  if (host.endsWith("instagram.com")) return "instagram";
  if (host.endsWith("youtube.com") || host === "youtu.be") return "youtube";
  return "website";
}

/** Only public http(s) addresses: no localhost or bare IP addresses. */
export function assertSafeUrl(raw: string): URL {
  const url = new URL(raw);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Only web links (http or https) can be read");
  }
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(host) ||
    host.includes(":") ||
    !host.includes(".")
  ) {
    throw new Error("That link can't be read");
  }
  return url;
}

async function fetchText(
  url: string,
  accept = "text/html",
  userAgent = BROWSER_UA,
): Promise<{ text: string; finalUrl: string }> {
  const res = await fetch(url, {
    headers: { "User-Agent": userAgent, Accept: accept, "Accept-Language": "en-US,en;q=0.9" },
    redirect: "follow",
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  const reader = res.body?.getReader();
  if (!reader) return { text: await res.text(), finalUrl: res.url || url };
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
  }
  reader.cancel().catch(() => {});
  const all = new Uint8Array(size);
  let offset = 0;
  for (const c of chunks) {
    all.set(c, offset);
    offset += c.length;
  }
  return { text: new TextDecoder().decode(all), finalUrl: res.url || url };
}

async function fetchJson(url: string, userAgent = BROWSER_UA): Promise<Record<string, unknown>> {
  const { text } = await fetchText(url, "application/json", userAgent);
  return JSON.parse(text);
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

export function metaContent(html: string, key: string): string | undefined {
  const esc = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${esc}["'][^>]*content=["']([^"']*)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${esc}["']`, "i"),
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (m?.[1]) return decodeEntities(m[1]).trim();
  }
  return undefined;
}

/** Finds a schema.org Recipe in the page's JSON-LD blocks. */
export function findJsonLdRecipe(html: string): Record<string, unknown> | undefined {
  const blocks = html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const b of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(b[1].trim());
    } catch {
      continue;
    }
    const found = searchRecipe(data);
    if (found) return found;
  }
  return undefined;
}

function searchRecipe(node: unknown, depth = 0): Record<string, unknown> | undefined {
  if (!node || typeof node !== "object" || depth > 6) return undefined;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = searchRecipe(n, depth + 1);
      if (r) return r;
    }
    return undefined;
  }
  const obj = node as Record<string, unknown>;
  const type = obj["@type"];
  const types = Array.isArray(type) ? type : [type];
  if (types.some((t) => typeof t === "string" && t.toLowerCase() === "recipe")) return obj;
  for (const key of ["@graph", "mainEntity", "itemListElement"]) {
    const r = searchRecipe(obj[key], depth + 1);
    if (r) return r;
  }
  return undefined;
}

function firstImage(img: unknown): string | undefined {
  if (!img) return undefined;
  if (typeof img === "string") return img;
  if (Array.isArray(img)) return firstImage(img[0]);
  if (typeof img === "object") return firstImage((img as Record<string, unknown>).url);
  return undefined;
}

/** Visible-ish page text, for sites without structured recipe data. */
export function pageText(html: string, limit = 20_000): string {
  const body = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<(nav|header|footer|aside|svg|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<(br|\/p|\/li|\/h\d|\/div)[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");
  return decodeEntities(body)
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, limit);
}

function youtubeId(url: URL): string | undefined {
  if (url.hostname === "youtu.be") return url.pathname.slice(1).split("/")[0];
  if (url.pathname.startsWith("/shorts/")) return url.pathname.split("/")[2];
  if (url.pathname.startsWith("/live/")) return url.pathname.split("/")[2];
  return url.searchParams.get("v") ?? undefined;
}

/** The numeric video id from any TikTok address form. */
export function tiktokVideoId(url: string): string | undefined {
  return url.match(/\/(?:video|photo|v)\/(\d{8,})/)?.[1] ?? url.match(/[?&](?:item_id|share_item_id)=(\d{8,})/)?.[1];
}

/** The caption from a TikTok video page, which embeds it as JSON and meta tags. */
export function tiktokCaptionFromHtml(html: string): { caption?: string; author?: string; cover?: string } {
  const unjson = (s: string) => {
    try {
      return JSON.parse(`"${s}"`) as string;
    } catch {
      return s;
    }
  };
  const desc = html.match(/"desc":"((?:[^"\\]|\\.)*)"/)?.[1];
  const author = html.match(/"uniqueId":"((?:[^"\\]|\\.)*)"/)?.[1];
  const cover = html.match(/"(?:originCover|cover)":"((?:[^"\\]|\\.)*)"/)?.[1];
  return {
    caption: (desc ? unjson(desc) : undefined) || metaContent(html, "og:description") || metaContent(html, "description"),
    author: author ? unjson(author) : undefined,
    cover: cover ? unjson(cover) : metaContent(html, "og:image"),
  };
}

async function readTikTok(info: SourceInfo) {
  const original = info.url;
  let resolved = original;
  let html = "";
  // Short links (tiktok.com/t/..., vm.tiktok.com/...) redirect to the video page.
  try {
    const page = await fetchText(original, "text/html", DESKTOP_UA);
    resolved = page.finalUrl;
    html = page.text;
  } catch {
    /* try the caption service with the link as given */
  }
  const id = tiktokVideoId(resolved) ?? tiktokVideoId(original) ?? tiktokVideoId(html.slice(0, 200_000));
  const user = resolved.match(/\/@([^/?#]+)/)?.[1];
  const canonical = id ? `https://www.tiktok.com/@${user ?? "_"}/video/${id}` : undefined;
  if (canonical) info.url = canonical;

  // 1. TikTok's caption service.
  for (const candidate of new Set([canonical, resolved.split("?")[0], original].filter(Boolean) as string[])) {
    try {
      const data = await fetchJson(`https://www.tiktok.com/oembed?url=${encodeURIComponent(candidate)}`, DESKTOP_UA);
      if (typeof data.title === "string" && data.title.trim()) {
        info.title = data.title;
        info.author = data.author_name ? String(data.author_name) : undefined;
        info.thumbnail = data.thumbnail_url ? String(data.thumbnail_url) : undefined;
        info.text = data.title;
        if (!user && typeof data.author_unique_id === "string" && id) {
          info.url = `https://www.tiktok.com/@${data.author_unique_id}/video/${id}`;
        }
        return;
      }
    } catch {
      /* try the next form */
    }
  }

  // 2. The video page itself.
  if (!html && canonical) {
    try {
      html = (await fetchText(canonical, "text/html", DESKTOP_UA)).text;
    } catch {
      /* nothing more to try */
    }
  }
  const fromPage = html ? tiktokCaptionFromHtml(html) : {};
  if (fromPage.caption) {
    info.text = fromPage.caption;
    info.title = fromPage.caption.split("\n")[0].slice(0, 120);
    info.author = fromPage.author;
    info.thumbnail = fromPage.cover;
    if (fromPage.author && id) info.url = `https://www.tiktok.com/@${fromPage.author}/video/${id}`;
    return;
  }
  info.warnings.push(
    "TikTok didn't share this video's caption. In TikTok, press and hold the caption to copy it, then paste it into the caption box.",
  );
}

async function readYouTube(info: SourceInfo) {
  const id = youtubeId(new URL(info.url));
  if (!id) throw new Error("Couldn't find the video in that YouTube link");
  const watch = `https://www.youtube.com/watch?v=${id}`;
  try {
    const data = await fetchJson(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(watch)}`);
    info.title = String(data.title ?? "");
    info.author = data.author_name ? String(data.author_name) : undefined;
  } catch {
    /* description below may still work */
  }
  info.thumbnail = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  try {
    const { text: html } = await fetchText(watch);
    const m = html.match(/"shortDescription":"((?:[^"\\]|\\.)*)"/);
    const description = m ? (JSON.parse(`"${m[1]}"`) as string) : metaContent(html, "og:description") ?? "";
    info.title ||= metaContent(html, "og:title");
    info.text = [info.title, description].filter(Boolean).join("\n\n");
  } catch (e) {
    info.text = info.title ?? "";
    info.warnings.push(`Couldn't read the video description (${(e as Error).message}).`);
  }
}

async function readInstagram(info: SourceInfo) {
  const { text: html } = await fetchText(info.url);
  const caption = metaContent(html, "og:description") ?? metaContent(html, "description");
  info.title = metaContent(html, "og:title");
  info.thumbnail = metaContent(html, "og:image");
  info.text = [info.title, caption].filter(Boolean).join("\n\n");
  if (!caption || caption.length < 80) {
    info.warnings.push(
      "Instagram only shared part of the caption. Copy the caption from Instagram and paste it in to get the full recipe.",
    );
  }
}

async function readWebsite(info: SourceInfo) {
  const { text: html, finalUrl } = await fetchText(info.url);
  info.url = finalUrl;
  info.title = metaContent(html, "og:title") ?? html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim();
  info.thumbnail = metaContent(html, "og:image");
  info.author = metaContent(html, "og:site_name");
  const recipe = findJsonLdRecipe(html);
  if (recipe) {
    info.structuredRecipe = recipe;
    if (typeof recipe.name === "string") info.title = decodeEntities(recipe.name);
    info.thumbnail = firstImage(recipe.image) ?? info.thumbnail;
    info.text = typeof recipe.description === "string" ? recipe.description : "";
  } else {
    info.text = pageText(html);
  }
}

export async function readSource(rawUrl: string): Promise<SourceInfo> {
  const url = assertSafeUrl(rawUrl.trim()).toString();
  const info: SourceInfo = { platform: detectPlatform(url), url, text: "", warnings: [] };
  try {
    if (info.platform === "tiktok") await readTikTok(info);
    else if (info.platform === "youtube") await readYouTube(info);
    else if (info.platform === "instagram") await readInstagram(info);
    else await readWebsite(info);
  } catch (e) {
    info.warnings.push(
      `Couldn't read that link (${(e as Error).message}). You can paste the caption or recipe text instead.`,
    );
  }
  if (info.title) info.title = decodeEntities(info.title);
  return info;
}
