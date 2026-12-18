// Run with: deno test supabase/functions/extract-recipe/sources_test.ts
import { assertSafeUrl, detectPlatform, findJsonLdRecipe, metaContent, pageText } from "./sources.ts";

function assertEquals(a: unknown, b: unknown) {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`Expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`);
}

Deno.test("detects platforms", () => {
  assertEquals(detectPlatform("https://vm.tiktok.com/ZM123/"), "tiktok");
  assertEquals(detectPlatform("https://www.instagram.com/reel/abc/"), "instagram");
  assertEquals(detectPlatform("https://youtu.be/xyz"), "youtube");
  assertEquals(detectPlatform("https://www.youtube.com/shorts/xyz"), "youtube");
  assertEquals(detectPlatform("https://www.budgetbytes.com/chicken/"), "website");
});

Deno.test("rejects unsafe links", () => {
  for (const bad of ["http://localhost/x", "http://10.0.0.1/", "file:///etc/passwd", "http://intranet/"]) {
    let threw = false;
    try { assertSafeUrl(bad); } catch { threw = true; }
    if (!threw) throw new Error(`should reject ${bad}`);
  }
  assertSafeUrl("https://www.tiktok.com/@a/video/1");
});

Deno.test("finds a Recipe inside @graph", () => {
  const html = `<html><head>
    <meta property="og:title" content="Chicken &amp; Rice Bowls">
    <script type="application/ld+json">{"@context":"https://schema.org","@graph":[
      {"@type":"WebPage","name":"x"},
      {"@type":["Recipe"],"name":"Chicken Rice Bowls","recipeIngredient":["2 lb chicken","1 cup rice"],
       "recipeInstructions":[{"@type":"HowToStep","text":"Cook rice."}]}]}</script>
  </head><body></body></html>`;
  const r = findJsonLdRecipe(html)!;
  assertEquals(r.name, "Chicken Rice Bowls");
  assertEquals(r.recipeIngredient, ["2 lb chicken", "1 cup rice"]);
  assertEquals(metaContent(html, "og:title"), "Chicken & Rice Bowls");
});

Deno.test("skips broken JSON-LD and reads page text", () => {
  const html = `<script type="application/ld+json">{not json</script><nav>Menu</nav><p>Ingredients</p><ul><li>1 onion</li></ul>`;
  assertEquals(findJsonLdRecipe(html), undefined);
  const text = pageText(html);
  if (text.includes("Menu") || !text.includes("1 onion")) throw new Error(text);
});

import { tiktokCaptionFromHtml, tiktokVideoId } from "./sources.ts";

Deno.test("finds TikTok video ids in every link form", () => {
  assertEquals(tiktokVideoId("https://www.tiktok.com/@chef/video/7412345678901234567?is_from_webapp=1"), "7412345678901234567");
  assertEquals(tiktokVideoId("https://m.tiktok.com/v/7412345678901234567.html"), "7412345678901234567");
  assertEquals(tiktokVideoId("https://www.tiktok.com/@chef/photo/7412345678901234567"), "7412345678901234567");
  assertEquals(tiktokVideoId("https://www.tiktok.com/t/ZTabc123/"), undefined);
});

Deno.test("reads a TikTok caption from the video page", () => {
  const html = `<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">{"itemStruct":{"id":"1","desc":"Chicken bowls \\u2764\\nIngredients: 2 lb chicken","author":{"uniqueId":"mealprepmike"},"video":{"cover":"https:\\/\\/p16.tiktokcdn.com\\/a.jpeg"}}}</script>`;
  const r = tiktokCaptionFromHtml(html);
  assertEquals(r.caption, "Chicken bowls ❤\nIngredients: 2 lb chicken");
  assertEquals(r.author, "mealprepmike");
  assertEquals(r.cover, "https://p16.tiktokcdn.com/a.jpeg");
});
