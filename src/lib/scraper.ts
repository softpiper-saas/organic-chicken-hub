import { db } from "@/lib/db";
import {
  priceHistory,
  productCategories,
  products,
  scrapingConfigs,
  vendors,
} from "@/db/schema";
import { profileForCategory } from "@/lib/nutrition";
import { isFoodCategory, resolveProductCategory } from "@/lib/category-inference";
import { normalizePackagePrice, packageFromText } from "@/lib/product-pricing";
import { normalizeProductUrl } from "@/lib/product-url";
import { eq } from "drizzle-orm";
import { FirecrawlAppV1 } from "@mendable/firecrawl-js";
import { z } from "zod/v3";

const productExtractSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  price: z.number(),
  vendor: z.string(),
  url: z.string().optional(),
  category: z.string().optional(),
  foodType: z.string().optional(),
  packageSize: z.number().optional(),
  packageUnit: z.string().optional(),
  imageUrl: z.string().optional(),
  isOrganic: z.boolean().optional(),
  inStock: z.boolean().optional(),
});

type ExtractedProduct = z.infer<typeof productExtractSchema>;

const productCollectionExtractSchema = z.object({
  products: z.array(productExtractSchema),
});

type ProductScrapeResponse = {
  success: boolean;
  extract?: ExtractedProduct | { products: ExtractedProduct[] };
  error?: string;
};

type FirecrawlScrapeClient = {
  scrapeUrl: (url: string, params: unknown) => Promise<ProductScrapeResponse>;
};

type ScrapeTarget = {
  id?: string;
  url: string;
  vendorName: string | null;
  category: string | null;
  sourceType: string | null;
};

let firecrawl: FirecrawlScrapeClient | null = null;

// Created on first use so builds do not need the API key. The v1 client is
// required: the package's default client dropped the "extract" format.
function getFirecrawl() {
  firecrawl ??= new FirecrawlAppV1({
    apiKey: process.env.FIRECRAWL_API_KEY,
  }) as unknown as FirecrawlScrapeClient;
  return firecrawl;
}

const organicClaimPattern = /\borganic(ally)?\b|অর্গানিক|জৈব/iu;
const organicDenialPattern = /\b(non|not|isn't|without)[-\s]+(certified\s+)?organic/i;

function decodeHtmlEntities(value: string) {
  const namedEntities: Record<string, string> = {
    amp: "&",
    quot: "\"",
    apos: "'",
    lt: "<",
    gt: ">",
    nbsp: " ",
  };

  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, entity: string) => {
    const normalizedEntity = entity.toLowerCase();

    if (normalizedEntity.startsWith("#x")) {
      return String.fromCodePoint(Number.parseInt(normalizedEntity.slice(2), 16));
    }

    if (normalizedEntity.startsWith("#")) {
      return String.fromCodePoint(Number.parseInt(normalizedEntity.slice(1), 10));
    }

    return namedEntities[normalizedEntity] ?? match;
  });
}

function cleanText(value?: string | null) {
  if (!value) return undefined;

  const withoutHiddenContent = value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ");
  const withoutTags = withoutHiddenContent.replace(/<[^>]+>/g, " ");
  const normalized = decodeHtmlEntities(withoutTags).replace(/\s+/g, " ").trim();

  return normalized || undefined;
}

function escapedRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function extractMetaContent(html: string, name: string) {
  const escapedName = escapedRegExp(name);
  const propertyFirst = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escapedName}["'][^>]+content=["']([^"']+)["'][^>]*>`,
    "i"
  );
  const contentFirst = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escapedName}["'][^>]*>`,
    "i"
  );

  return cleanText(html.match(propertyFirst)?.[1] ?? html.match(contentFirst)?.[1]);
}

function extractFirstHtmlMatch(html: string, pattern: RegExp) {
  return cleanText(html.match(pattern)?.[1]);
}

function parsePriceValue(value?: string | null) {
  if (!value) return null;

  const parsed = Number(value.replace(/,/g, ""));
  return Number.isFinite(parsed) ? Math.round(parsed) : null;
}

function extractPriceFromHtml(html: string) {
  const metaPrice =
    parsePriceValue(extractMetaContent(html, "product:price:amount")) ??
    parsePriceValue(extractMetaContent(html, "og:price:amount"));

  if (metaPrice) return metaPrice;

  const visiblePrice =
    html.match(/(?:৳|Tk\.?|BDT)\s*([0-9][0-9,]*(?:\.\d{1,2})?)/i)?.[1] ??
    html.match(/([0-9][0-9,]*(?:\.\d{1,2})?)\s*(?:৳|Tk\.?|BDT)/i)?.[1];

  const parsedVisiblePrice = parsePriceValue(visiblePrice);
  if (parsedVisiblePrice) return parsedVisiblePrice;

  return parsePriceValue(html.match(/"price"\s*:\s*"?([0-9][0-9,.]*)"?/i)?.[1]);
}

/**
 * Whether the vendor describes this product as organic. Only the product's own text
 * counts: a shop called "Organic Store" does not make everything it sells organic.
 */
function vendorClaimsOrganic(product: ExtractedProduct) {
  const text = `${product.name} ${product.description ?? ""}`;
  if (organicDenialPattern.test(text)) return false;
  return product.isOrganic === true || organicClaimPattern.test(text);
}

async function findOrCreateCategory(category: string) {
  const existing = await db
    .select()
    .from(productCategories)
    .where(eq(productCategories.slug, category));

  if (existing.length > 0) return existing[0];

  const inserted = await db
    .insert(productCategories)
    .values({
      name: category.charAt(0).toUpperCase() + category.slice(1),
      slug: category,
    })
    .returning();

  return inserted[0];
}

async function findOrCreateVendor(name: string, url: string, category: string | null) {
  const vendorUrl = new URL(url).origin;
  const existing = await db.select().from(vendors).where(eq(vendors.url, vendorUrl));

  if (existing.length > 0) return existing[0];

  const inserted = await db
    .insert(vendors)
    .values({
      name,
      url: vendorUrl,
      category,
      deliveryArea: "Bangladesh",
    })
    .returning();

  return inserted[0];
}

async function scrapeProductPageFallback(config: ScrapeTarget): Promise<ExtractedProduct | null> {
  try {
    const response = await fetch(config.url, {
      signal: AbortSignal.timeout(15000),
      headers: {
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "en-US,en;q=0.9,bn;q=0.8",
        "user-agent":
          "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      },
    });

    if (!response.ok) {
      console.error(`HTML fallback failed for ${config.url}. Status code: ${response.status}`);
      return null;
    }

    const html = await response.text();
    const title = extractFirstHtmlMatch(html, /<title[^>]*>([\s\S]*?)<\/title>/i);
    const heading = extractFirstHtmlMatch(html, /<h1[^>]*>([\s\S]*?)<\/h1>/i);
    const metaTitle = extractMetaContent(html, "og:title");
    const name = heading ?? metaTitle ?? title?.replace(/\s*[-|].*$/, "");
    const price = extractPriceFromHtml(html);

    if (!name || !price) {
      console.error(`HTML fallback could not identify a product name and price for ${config.url}`);
      return null;
    }

    const description =
      extractMetaContent(html, "description") ??
      extractMetaContent(html, "og:description") ??
      extractFirstHtmlMatch(html, /<div[^>]+class=["'][^"']*(?:description|product__description)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    const imageUrl =
      extractMetaContent(html, "og:image") ??
      extractMetaContent(html, "twitter:image");
    const packageInfo = packageFromText(name);

    return {
      name,
      description,
      price,
      vendor: config.vendorName || new URL(config.url).hostname,
      url: config.url,
      packageSize: packageInfo?.size,
      packageUnit: packageInfo?.unit,
      imageUrl,
      inStock: !/(sold\s*out|out\s+of\s+stock|stock\s+out)/i.test(cleanText(html) ?? ""),
    };
  } catch (error) {
    console.error(`HTML fallback failed for ${config.url}:`, error);
    return null;
  }
}

function extractedProductsFromResult(extract: ProductScrapeResponse["extract"]) {
  if (!extract) return [];
  if ("products" in extract) return extract.products;
  return [extract];
}

function normalizeScrapedPrice(
  data: ExtractedProduct,
  category: string | null,
  existing?: typeof products.$inferSelect
) {
  const scraped = normalizePackagePrice({ ...data, category });
  const isComparable =
    scraped.normalizedPricePerKg !== null ||
    (category === "egg" && scraped.normalizedPricePerUnit !== null);
  if (isComparable || !existing?.packageSize || !existing.packageUnit) return scraped;

  // Keep a package size an admin already filled in when the page does not state one.
  // Older scrapes stored "1 pc" for every egg pack of unknown size, so skip those.
  if (category === "egg" && existing.packageSize <= 1) return scraped;

  return normalizePackagePrice({
    name: data.name,
    price: data.price,
    category,
    packageSize: existing.packageSize,
    packageUnit: existing.packageUnit,
  });
}

async function upsertProduct(data: ExtractedProduct, config: ScrapeTarget) {
  const productUrl = normalizeProductUrl(data.url || config.url, config.url);
  const existing = await db.select().from(products).where(eq(products.url, productUrl));
  const existingCategory = existing[0]?.category ?? null;
  const category =
    resolveProductCategory({
      name: data.name,
      extractedCategory: data.category,
      sourceCategory: config.category,
    }) ??
    // Keep custom categories an admin assigned, such as "honey".
    (isFoodCategory(existingCategory) ? null : existingCategory);
  const categoryRecord = category ? await findOrCreateCategory(category) : null;
  const vendorName = data.vendor || config.vendorName || new URL(config.url).hostname;
  const vendorRecord = await findOrCreateVendor(vendorName, productUrl, category);
  const profile = isFoodCategory(category) ? profileForCategory(category, data.name) : undefined;
  // Set on first scrape only, so an admin's correction is not undone by later scrapes.
  const isOrganic = existing[0]?.isOrganic ?? vendorClaimsOrganic(data);
  const normalizedPrices = normalizeScrapedPrice(data, category, existing[0]);

  if (existing.length > 0) {
    const previousPrice = existing[0].price;
    await db.update(products)
      .set({
        name: data.name,
        description: data.description,
        price: data.price,
        vendor: vendorName,
        vendorId: vendorRecord.id,
        sourceConfigId: config.id ?? existing[0].sourceConfigId,
        categoryId: categoryRecord?.id ?? null,
        category,
        foodType: data.foodType || profile?.foodType,
        packageSize: normalizedPrices.packageSize,
        packageUnit: normalizedPrices.packageUnit,
        normalizedPricePerKg: normalizedPrices.normalizedPricePerKg,
        normalizedPricePerUnit: normalizedPrices.normalizedPricePerUnit,
        imageUrl: data.imageUrl,
        isOrganic,
        inStock: data.inStock ?? true,
        nutritionVerified: Boolean(profile),
        lastScrapedAt: new Date()
      })
      .where(eq(products.id, existing[0].id));

    if (previousPrice !== data.price) {
      await db.insert(priceHistory).values({
        productId: existing[0].id,
        price: data.price,
      });
    }

    return { ...data, url: productUrl, category, foodType: data.foodType || profile?.foodType, isOrganic, status: "updated" };
  }

  const inserted = await db.insert(products).values({
    name: data.name,
    description: data.description,
    price: data.price,
    vendor: vendorName,
    vendorId: vendorRecord.id,
    sourceConfigId: config.id ?? null,
    categoryId: categoryRecord?.id ?? null,
    category,
    foodType: data.foodType || profile?.foodType,
    url: productUrl,
    packageSize: normalizedPrices.packageSize,
    packageUnit: normalizedPrices.packageUnit,
    normalizedPricePerKg: normalizedPrices.normalizedPricePerKg,
    normalizedPricePerUnit: normalizedPrices.normalizedPricePerUnit,
    imageUrl: data.imageUrl,
    isOrganic,
    inStock: data.inStock ?? true,
    nutritionVerified: Boolean(profile),
  }).returning();

  await db.insert(priceHistory).values({
    productId: inserted[0].id,
    price: data.price,
  });

  return { ...data, url: productUrl, category, foodType: data.foodType || profile?.foodType, isOrganic, status: "inserted" };
}

const categoryPromptRule =
  "category must be one of chicken, egg, fish, lentil, nuts, seeds, dairy, beef, or other, based on the product itself.";
const packagePromptRule =
  "packageSize and packageUnit must describe what the listed price buys. If the price is per kg, return packageSize 1 and packageUnit kg. Leave both out when the page does not state them; never guess.";

async function scrapeTargets(configs: ScrapeTarget[], updateConfigTimestamps: boolean) {
  const results = [];

  for (const config of configs) {
    console.log(`Scraping URL: ${config.url}`);
    try {
      const isCollectionPage = config.sourceType === "collection_page";
      let scrapeResult: ProductScrapeResponse | null = null;

      try {
        scrapeResult = await getFirecrawl().scrapeUrl(config.url, {
          formats: ["extract"],
          extract: {
            prompt: isCollectionPage
              ? `Extract product cards from this collection page. For each product, return name, brief description when available, price as an integer in Tk, vendor name, product URL, image URL, category, foodType, packageSize, packageUnit, stock status, and whether the product is explicitly labeled organic. ${categoryPromptRule} Default vendor is ${config.vendorName || "the source website"}. ${packagePromptRule}`
              : `Extract the product name, description, price as an integer in Tk, vendor name, product URL, image URL, category, foodType, packageSize, packageUnit, stock status, and whether the product is explicitly labeled organic from this product page. ${categoryPromptRule} Default vendor is ${config.vendorName || "the source website"}. ${packagePromptRule}`,
            schema: isCollectionPage ? productCollectionExtractSchema : productExtractSchema,
          }
        });
      } catch (error) {
        console.error(`Firecrawl failed for ${config.url}:`, error);
      }

      let extractedProducts = scrapeResult?.success
        ? extractedProductsFromResult(scrapeResult.extract)
        : [];

      if (extractedProducts.length === 0 && !isCollectionPage) {
        const fallbackProduct = await scrapeProductPageFallback(config);
        if (fallbackProduct) {
          extractedProducts = [fallbackProduct];
        }
      }

      if (extractedProducts.length === 0) {
        if (scrapeResult && !scrapeResult.success) {
          console.error(`Failed to scrape ${config.url}:`, scrapeResult.error);
        }
        console.error(`No data extracted for ${config.url}`);
        continue;
      }

      for (const data of extractedProducts) {
        results.push(await upsertProduct(data, config));
      }
      
      // Update last scraped time for config
      if (updateConfigTimestamps && config.id) {
        await db.update(scrapingConfigs)
          .set({ lastScrapedAt: new Date() })
          .where(eq(scrapingConfigs.id, config.id));
      }

    } catch (error) {
      console.error(`Error scraping ${config.url}:`, error);
    }
  }

  return results;
}

export async function scrapeProducts(options: { sourceId?: string; productId?: string } = {}) {
  console.log("Starting scrape job...");

  if (options.sourceId) {
    const configs = await db
      .select()
      .from(scrapingConfigs)
      .where(eq(scrapingConfigs.id, options.sourceId));

    if (configs.length === 0) {
      console.log("No scraping config found for requested source.");
      return [];
    }

    return scrapeTargets(configs, true);
  }

  if (options.productId) {
    const productRows = await db
      .select()
      .from(products)
      .where(eq(products.id, options.productId));

    if (productRows.length === 0) {
      console.log("No product found for requested scrape.");
      return [];
    }

    const product = productRows[0];
    return scrapeTargets([
      {
        url: product.url,
        vendorName: product.vendor,
        category: product.category,
        sourceType: "product_page",
      },
    ], false);
  }

  const configs = await db.select().from(scrapingConfigs).where(eq(scrapingConfigs.isActive, true));

  if (configs.length === 0) {
    console.log("No active scraping configs found.");
    return [];
  }

  return scrapeTargets(configs, true);
}

const SCHEDULE_HOURS = 6;
const MIN_ROTATION_SLOTS = 12;

/**
 * Scrapes one active source per scheduled run, chosen by rotating through them.
 * With 12 slots of 6 hours, each source runs at most once every 3 days, and a
 * broken source cannot block the others. Extra slots do nothing.
 */
export async function scrapeNextScheduledSource(now = Date.now()) {
  const configs = await db
    .select()
    .from(scrapingConfigs)
    .where(eq(scrapingConfigs.isActive, true))
    .orderBy(scrapingConfigs.createdAt, scrapingConfigs.id);

  const run = Math.floor(now / (SCHEDULE_HOURS * 60 * 60 * 1000));
  const config = configs[run % Math.max(configs.length, MIN_ROTATION_SLOTS)];
  if (!config) return [];

  return scrapeTargets([config], true);
}
