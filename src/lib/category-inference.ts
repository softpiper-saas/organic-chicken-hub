import { FoodCategory } from "@/types/protein-planner";

const knownCategories: readonly FoodCategory[] = [
  "chicken",
  "egg",
  "fish",
  "lentil",
  "nuts",
  "seeds",
  "dairy",
  "beef",
];

// Order matters: "chicken eggs" are eggs, and "fish" wins over generic words.
const categorySignals: [FoodCategory, RegExp][] = [
  ["fish", /\b(fish|seafood|rui|ilish|hilsh?a|pabda|katla|tilapia|salmon|tuna|shrimps?|prawns?)\b|মাছ/iu],
  ["nuts", /\b(nuts?|almonds?|cashews?|pistachios?|walnuts?|peanuts?)\b|বাদাম/iu],
  ["seeds", /\b(seeds?|chia|flax)\b/iu],
  ["egg", /\beggs?\b|ডিম/iu],
  ["lentil", /\b(lentils?|dal|daal|pulses?)\b|ডাল/iu],
  ["dairy", /\b(milk|yogh?urt|curd|paneer|cheese)\b|দুধ/iu],
  ["beef", /\bbeef\b|গরু/iu],
  ["chicken", /\b(chicken|poultry|broiler|sonali)\b|মুরগি/iu],
];

export function isFoodCategory(value?: string | null): value is FoodCategory {
  return knownCategories.includes(value as FoodCategory);
}

function slugify(value?: string | null) {
  return value?.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || null;
}

function matchSignals(text?: string | null) {
  if (!text) return null;
  return categorySignals.find(([, pattern]) => pattern.test(text))?.[0] ?? null;
}

/**
 * Resolves a scraped product's category. Falls back to the source's configured
 * category (which may be a custom one such as "honey"), never to a fixed default.
 * "other" means the product is none of the protein foods, so a protein source
 * category is not applied to it.
 */
export function resolveProductCategory(input: {
  name: string;
  extractedCategory?: string | null;
  sourceCategory?: string | null;
}): string | null {
  const extracted = slugify(input.extractedCategory);
  if (isFoodCategory(extracted)) return extracted;

  const source = slugify(input.sourceCategory);
  if (extracted && extracted === source) return source;
  if (extracted === "other") return isFoodCategory(source) ? null : source;

  return matchSignals(input.name) ?? matchSignals(input.extractedCategory) ?? source;
}
