// Supabase Edge Function: turns a shared link (and/or pasted caption text)
// into a clean recipe: title, style, ingredients and steps.
// Also estimates how many meal-prep servings the ingredients make; send
// { mode: "estimate", ingredients: [...] } to get only that estimate, or
// { mode: "grocery", recipes: [{ title, ingredients, scale }] } for a combined shopping list.
//
// Needs the secret ANTHROPIC_API_KEY (Supabase dashboard -> Edge Functions -> Secrets).
// Only signed-in users can call it: Supabase checks their login token first.

import Anthropic from "npm:@anthropic-ai/sdk@1.22.0";
import { betaZodOutputFormat } from "npm:@anthropic-ai/sdk@1.22.0/helpers/beta/zod";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@4.6.7";
import { assertSafeUrl, readSource, type SourceInfo } from "./sources.ts";

const MODEL = "claude-opus-5-5";

const DEFAULT_STYLES = [
  "Mexican", "Italian", "Pasta", "Asian", "Indian", "Mediterranean", "American",
  "Roast", "Stir Fry", "Bowls", "Soups & Stews", "Salads", "Breakfast", "Snacks", "Dessert",
];

const SERVING = "one meal-prep container: a filling adult meal of about 5-6 oz (150-170 g) cooked protein " +
  "plus a normal portion of carbs and vegetables, roughly 500-650 calories";

const estimatedServings = z.number().int().nullable().describe(
  `How many servings the ingredient amounts make, where one serving is ${SERVING}. ` +
    "Work it out from the amounts, not from any servings number the recipe states. Null if the amounts are too vague to estimate.",
);

const RecipeSchema = z.object({
  has_recipe: z.boolean().describe("True if the text contains at least an ingredient list or cooking steps."),
  title: z.string().describe("Short, clear meal name, e.g. 'Chicken Burrito Bowls'. No hashtags or emojis."),
  style: z.string().describe("One cuisine/meal style label for grouping."),
  ingredients: z.array(z.string()).describe("One ingredient per item, with amount if given, e.g. '2 lb chicken thighs'."),
  instructions: z.array(z.string()).describe("Cooking steps in order, one step per item, without numbering."),
  servings: z.string().nullable().describe("Servings or number of meal-prep containers, if stated."),
  prep_time: z.string().nullable().describe("Total or prep/cook time, if stated."),
  estimated_servings: estimatedServings,
});

const EstimateSchema = z.object({ estimated_servings: estimatedServings });

const SECTIONS = [
  "Produce", "Meat & Seafood", "Dairy & Eggs", "Bakery", "Pantry", "Canned & Jarred",
  "Spices & Seasonings", "Frozen", "Other",
] as const;

const GrocerySchema = z.object({
  items: z.array(z.object({
    name: z.string().describe("What to buy, plain and short, e.g. 'Boneless chicken thighs'."),
    amount: z.string().describe("How much to buy in store-friendly units, e.g. '3.5 lb', '2 cans (15 oz)', '1 bunch'."),
    section: z.enum(SECTIONS).describe("Store section."),
    staple: z.boolean().describe("True for pantry staples most kitchens already have: salt, pepper, cooking oils, common dried spices, sugar, flour, soy sauce, vinegar and similar."),
    for_meals: z.array(z.string()).describe("Titles of the recipes that use this item."),
  })),
});

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "Content-Type": "application/json" },
  });
}

/**
 * Copies the video thumbnail into Supabase Storage, because TikTok and
 * Instagram image links stop working after a few days.
 */
async function keepThumbnail(src: string | undefined): Promise<string | null> {
  if (!src) return null;
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return src;
  try {
    assertSafeUrl(src);
    const res = await fetch(src, { signal: AbortSignal.timeout(10_000) });
    const type = res.headers.get("content-type") ?? "";
    if (!res.ok || !type.startsWith("image/")) return src;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > 5_000_000) return src;
    const ext = type.includes("png") ? "png" : type.includes("webp") ? "webp" : "jpg";
    const path = `${crypto.randomUUID()}.${ext}`;
    const admin = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });
    const { error } = await admin.storage.from("thumbnails").upload(path, bytes, { contentType: type });
    if (error) return src;
    return admin.storage.from("thumbnails").getPublicUrl(path).data.publicUrl;
  } catch {
    return src;
  }
}

function buildPrompt(source: SourceInfo | null, pasted: string, styles: string[]) {
  const parts: string[] = [];
  if (source) {
    parts.push(`Source: ${source.platform} (${source.url})`);
    if (source.title) parts.push(`Title: ${source.title}`);
    if (source.author) parts.push(`Creator: ${source.author}`);
    if (source.text) parts.push(`Caption / description / page text:\n${source.text}`);
    if (source.structuredRecipe) {
      parts.push(`Structured recipe data from the page (schema.org JSON):\n${JSON.stringify(source.structuredRecipe).slice(0, 30_000)}`);
    }
  }
  if (pasted.trim()) parts.push(`Text the user pasted:\n${pasted.trim().slice(0, 30_000)}`);

  return `Extract a meal-prep recipe from the material below, which comes from a social video or recipe web page.

Rules:
- Use only what the material says. Never invent ingredients, amounts or steps. If there are no cooking steps, return an empty instructions list; same for ingredients.
- Ignore hashtags, sponsor plugs, "follow for more" and similar filler.
- Keep amounts and units exactly as written. Tidy wording and fix obvious typos only.
- For style, pick the best fit from this list: ${styles.join(", ")}. Only if none fits, give a new short label (1-2 words, Title Case).
- If the material has no recipe at all, set has_recipe to false but still give the best title and style you can.
- For estimated_servings, estimate from the ingredient amounts how many servings the recipe makes, where one serving is ${SERVING}. This can differ from the servings the recipe states.

<material>
${parts.join("\n\n")}
</material>`;
}

function apiError(e: unknown) {
  if (e instanceof Anthropic.AuthenticationError) {
    return json({ error: "The app's AI key is missing or wrong. Check ANTHROPIC_API_KEY in Supabase." }, 500);
  }
  if (e instanceof Anthropic.RateLimitError) {
    return json({ error: "Too many requests right now. Try again in a minute." }, 429);
  }
  if (e instanceof Anthropic.APIError) {
    return json({ error: `AI request failed (${e.status}). Try again.` }, 502);
  }
  return json({ error: `Something went wrong: ${(e as Error).message}` }, 500);
}

/** Estimate-only mode: how many meal-prep servings an ingredient list makes. */
async function estimate(ingredients: string[]) {
  const list = ingredients.filter((i) => typeof i === "string" && i.trim()).map((i) => i.trim().slice(0, 300)).slice(0, 80);
  if (!list.length) return json({ estimated_servings: null });
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  try {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // If the model declines a request, the API retries it on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(EstimateSchema) },
      messages: [{
        role: "user",
        content: `Estimate how many servings this ingredient list makes, where one serving is ${SERVING}.

<ingredients>
${list.join("\n")}
</ingredients>`,
      }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) return json({ estimated_servings: null });
    return json({ estimated_servings: response.parsed_output.estimated_servings });
  } catch (e) {
    return apiError(e);
  }
}

interface GroceryRecipe { title: string; ingredients: string[]; scale: number }

/** Grocery mode: one combined, scaled shopping list for several recipes. */
async function grocery(recipes: GroceryRecipe[]) {
  const list = recipes
    .filter((r) => r && typeof r.title === "string" && Array.isArray(r.ingredients))
    .slice(0, 30)
    .map((r) => ({
      title: r.title.slice(0, 200),
      scale: Number.isFinite(r.scale) && r.scale > 0 && r.scale <= 20 ? Math.round(r.scale * 100) / 100 : 1,
      ingredients: r.ingredients.filter((i) => typeof i === "string" && i.trim()).map((i) => i.trim().slice(0, 300)).slice(0, 80),
    }))
    .filter((r) => r.ingredients.length);
  if (!list.length) return json({ items: [] });

  const material = list
    .map((r) => `## ${r.title} (make ${r.scale}x the recipe)\n${r.ingredients.map((i) => `- ${i}`).join("\n")}`)
    .join("\n\n");
  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  try {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // If the model declines a request, the API retries it on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(GrocerySchema) },
      messages: [{
        role: "user",
        content: `Make one grocery shopping list for cooking all of these recipes this week.

Rules:
- Multiply each recipe's amounts by its "make Nx" factor.
- Combine the same ingredient across recipes into one item with the total amount (e.g. chicken thighs in two recipes -> one item). Convert units so they add up.
- Give amounts the way a store sells them, rounded up to a sensible purchase: '3.5 lb', '2 cans (15 oz)', '1 bunch', '1 dozen'. Keep the total in brackets when helpful, e.g. '2 cans (about 3 cups)'.
- Leave out water. Keep optional ingredients, adding "(optional)" to the name.
- Mark pantry staples with staple = true; still include them.
- for_meals lists the recipe titles exactly as given.

<recipes>
${material}
</recipes>`,
      }],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return json({ error: "Couldn't build the grocery list this time. Try again." }, 502);
    }
    return json({ items: response.parsed_output.items });
  } catch (e) {
    return apiError(e);
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  let body: {
    url?: string; text?: string; styles?: string[]; mode?: string; ingredients?: string[]; recipes?: GroceryRecipe[];
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Send JSON: { url, text }" }, 400);
  }
  if (body.mode === "estimate") return estimate(Array.isArray(body.ingredients) ? body.ingredients : []);
  if (body.mode === "grocery") return grocery(Array.isArray(body.recipes) ? body.recipes : []);
  const url = (body.url ?? "").trim();
  const pasted = (body.text ?? "").trim();
  if (!url && !pasted) return json({ error: "Add a link or paste the recipe text." }, 400);

  const styles = Array.from(
    new Set([...(Array.isArray(body.styles) ? body.styles : []), ...DEFAULT_STYLES]
      .filter((s) => typeof s === "string" && s.trim())
      .map((s) => s.trim().slice(0, 30))),
  ).slice(0, 60);

  let source: SourceInfo | null = null;
  if (url) {
    try {
      source = await readSource(url);
    } catch (e) {
      return json({ error: (e as Error).message }, 400);
    }
  }
  const warnings = [...(source?.warnings ?? [])];
  const thumbnail = keepThumbnail(source?.thumbnail);
  const hasMaterial = Boolean(source?.text || source?.structuredRecipe || pasted);

  const base = {
    platform: source?.platform ?? "other",
    source_url: source?.url ?? null,
    author: source?.author ?? null,
    thumbnail_url: await thumbnail,
    raw_text: [source?.text, pasted].filter(Boolean).join("\n\n").slice(0, 20_000) || null,
  };

  if (!hasMaterial) {
    if (!warnings.length) {
      warnings.push("Couldn't find any text for this link. Paste the caption or recipe into the caption box and try again.");
    }
    return json({
      ...base,
      has_recipe: false,
      title: source?.title || "Untitled meal",
      style: "Other",
      ingredients: [],
      instructions: [],
      servings: null,
      prep_time: null,
      estimated_servings: null,
      warnings,
    });
  }

  const client = new Anthropic(); // reads ANTHROPIC_API_KEY
  try {
    const response = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 16000,
      // If the model declines a request, the API retries it on a fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: betaZodOutputFormat(RecipeSchema) },
      messages: [{ role: "user", content: buildPrompt(source, pasted, styles) }],
    });

    if (response.stop_reason === "refusal" || !response.parsed_output) {
      warnings.push("Couldn't turn this into a recipe automatically. You can fill it in yourself.");
      return json({
        ...base,
        has_recipe: false,
        title: source?.title || "Untitled meal",
        style: "Other",
        ingredients: [],
        instructions: [],
        servings: null,
        prep_time: null,
        estimated_servings: null,
        warnings,
      });
    }

    const r = response.parsed_output;
    if (!r.has_recipe) {
      warnings.push(
        "No written recipe was found. If the recipe is only spoken in the video, add the ingredients yourself or paste them from the comments.",
      );
    }
    return json({ ...base, ...r, warnings });
  } catch (e) {
    return apiError(e);
  }
});
