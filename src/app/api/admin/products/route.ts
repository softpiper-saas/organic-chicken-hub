import { NextResponse } from "next/server";
import { withAdmin } from "@/lib/admin-auth";
import { priceHistory, productCategories, products } from "@/db/schema";
import { db } from "@/lib/db";
import { normalizePackagePrice } from "@/lib/product-pricing";
import { normalizeProductUrl } from "@/lib/product-url";
import { desc, eq } from "drizzle-orm";

export const GET = withAdmin(async () => {
  try {
    const allProducts = await db.select().from(products).orderBy(desc(products.lastScrapedAt));
    return NextResponse.json(allProducts);
  } catch (error) {
    console.error("Error fetching admin products:", error);
    return NextResponse.json({ error: "Failed to fetch products" }, { status: 500 });
  }
});

async function categoryIdForSlug(category?: string | null) {
  if (!category) return null;

  const categoryRows = await db
    .select()
    .from(productCategories)
    .where(eq(productCategories.slug, category));

  return categoryRows[0]?.id ?? null;
}

function nullableNumber(value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.round(parsed) : null;
}

function nextString(value: unknown, fallback: string | null) {
  if (value === undefined) return fallback;
  if (value === null) return null;
  return String(value);
}

function nextBoolean(value: unknown, fallback: boolean | null) {
  if (value === undefined) return fallback;
  return Boolean(value);
}

function nextNumber(value: unknown, fallback: number | null) {
  if (value === undefined) return fallback;
  return nullableNumber(value);
}

function packageNumber(value: unknown) {
  const parsed = Number(value);
  return value !== null && value !== "" && Number.isFinite(parsed) ? parsed : null;
}

export const POST = withAdmin(async (req) => {
  try {
    const {
      name,
      description,
      price,
      vendor,
      url,
      category,
      foodType,
      packageSize,
      packageUnit,
      normalizedPricePerKg,
      normalizedPricePerUnit,
      imageUrl,
      isOrganic,
      inStock,
      nutritionVerified,
    } = await req.json();

    if (!name || !vendor || !url || price === undefined || price === null) {
      return NextResponse.json({ error: "Name, vendor, URL, and price are required" }, { status: 400 });
    }

    const normalizedUrl = normalizeProductUrl(url);
    const categoryId = await categoryIdForSlug(category);
    const derived = normalizePackagePrice({
      name,
      price: nullableNumber(price) ?? 0,
      category: category ?? null,
      packageSize: packageNumber(packageSize),
      packageUnit,
    });
    const inserted = await db
      .insert(products)
      .values({
        name,
        description,
        price: nullableNumber(price) ?? 0,
        vendor,
        url: normalizedUrl,
        category,
        categoryId,
        foodType,
        packageSize: derived.packageSize ?? nullableNumber(packageSize),
        packageUnit: derived.packageUnit ?? packageUnit,
        normalizedPricePerKg: nullableNumber(normalizedPricePerKg) ?? derived.normalizedPricePerKg,
        normalizedPricePerUnit: nullableNumber(normalizedPricePerUnit) ?? derived.normalizedPricePerUnit,
        imageUrl,
        isOrganic: Boolean(isOrganic),
        inStock: inStock ?? true,
        nutritionVerified: Boolean(nutritionVerified),
      })
      .returning();

    await db.insert(priceHistory).values({
      productId: inserted[0].id,
      price: inserted[0].price,
    });

    return NextResponse.json(inserted[0]);
  } catch (error) {
    console.error("Error creating admin product:", error);
    return NextResponse.json({ error: "Failed to create product" }, { status: 500 });
  }
});

export const PATCH = withAdmin(async (req) => {
  try {
    const {
      id,
      name,
      description,
      price,
      vendor,
      url,
      category,
      foodType,
      packageSize,
      packageUnit,
      normalizedPricePerKg,
      normalizedPricePerUnit,
      imageUrl,
      isOrganic,
      inStock,
      nutritionVerified,
    } = await req.json();

    if (!id) {
      return NextResponse.json({ error: "Product ID is required" }, { status: 400 });
    }

    const existing = await db.select().from(products).where(eq(products.id, id));
    if (existing.length === 0) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const nextPrice = nextNumber(price, existing[0].price) ?? existing[0].price;
    const nextUrl = nextString(url, existing[0].url) ?? existing[0].url;
    const nextCategory = nextString(category, existing[0].category);
    const categoryId = await categoryIdForSlug(nextCategory);
    const nextName = nextString(name, existing[0].name) ?? existing[0].name;
    const nextPackageUnit = nextString(packageUnit, existing[0].packageUnit);
    const derived = normalizePackagePrice({
      name: nextName,
      price: nextPrice,
      category: nextCategory,
      packageSize: packageSize === undefined ? existing[0].packageSize : packageNumber(packageSize),
      packageUnit: nextPackageUnit,
    });
    const pricingChanged =
      nextPrice !== existing[0].price ||
      derived.packageSize !== existing[0].packageSize ||
      derived.packageUnit !== existing[0].packageUnit;
    // The edit form resends old comparison prices, so refresh any the admin left untouched.
    const nextComparisonPrice = (requested: unknown, current: number | null, fresh: number | null) => {
      const next = nextNumber(requested, current);
      return next === null || (pricingChanged && next === current) ? fresh ?? next : next;
    };
    const updated = await db
      .update(products)
      .set({
        name: nextName,
        description: nextString(description, existing[0].description),
        price: nextPrice,
        vendor: nextString(vendor, existing[0].vendor) ?? existing[0].vendor,
        url: normalizeProductUrl(nextUrl),
        category: nextCategory,
        categoryId,
        foodType: nextString(foodType, existing[0].foodType),
        packageSize: derived.packageSize ?? nextNumber(packageSize, existing[0].packageSize),
        packageUnit: derived.packageUnit ?? nextPackageUnit,
        normalizedPricePerKg: nextComparisonPrice(
          normalizedPricePerKg,
          existing[0].normalizedPricePerKg,
          derived.normalizedPricePerKg
        ),
        normalizedPricePerUnit: nextComparisonPrice(
          normalizedPricePerUnit,
          existing[0].normalizedPricePerUnit,
          derived.normalizedPricePerUnit
        ),
        imageUrl: nextString(imageUrl, existing[0].imageUrl),
        isOrganic: nextBoolean(isOrganic, existing[0].isOrganic),
        inStock: nextBoolean(inStock, existing[0].inStock),
        nutritionVerified: nextBoolean(nutritionVerified, existing[0].nutritionVerified),
      })
      .where(eq(products.id, id))
      .returning();

    if (nextPrice !== existing[0].price) {
      await db.insert(priceHistory).values({
        productId: id,
        price: nextPrice,
      });
    }

    return NextResponse.json(updated[0]);
  } catch (error) {
    console.error("Error updating product nutrition mapping:", error);
    return NextResponse.json({ error: "Failed to update product" }, { status: 500 });
  }
});

export const DELETE = withAdmin(async (req) => {
  try {
    const { id } = await req.json();
    if (!id) {
      return NextResponse.json({ error: "Product ID is required" }, { status: 400 });
    }

    await db.delete(priceHistory).where(eq(priceHistory.productId, id));
    await db.delete(products).where(eq(products.id, id));

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error deleting product:", error);
    return NextResponse.json({ error: "Failed to delete product" }, { status: 500 });
  }
});
