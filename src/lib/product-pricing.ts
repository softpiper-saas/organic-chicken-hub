export type PackageInput = {
  name: string;
  price: number;
  category: string | null;
  packageSize?: number | null;
  packageUnit?: string | null;
};

export type PackagePricing = {
  packageSize: number | null;
  packageUnit: string | null;
  normalizedPricePerKg: number | null;
  normalizedPricePerUnit: number | null;
};

type Package = { size: number; unit: string };

const MILK_KG_PER_LITRE = 1.03;

export function normalizePackageUnit(value?: string | null) {
  const normalized = value?.toLowerCase().trim().replace(/\.$/, "");
  if (!normalized) return null;

  if (["kg", "kgs", "kilogram", "kilograms"].includes(normalized)) return "kg";
  if (["g", "gm", "gms", "gram", "grams"].includes(normalized)) return "g";
  if (["l", "ltr", "liter", "liters", "litre", "litres"].includes(normalized)) return "l";
  if (["ml", "milliliter", "milliliters", "millilitre", "millilitres"].includes(normalized)) return "ml";
  if (["pc", "pcs", "piece", "pieces", "egg", "eggs"].includes(normalized)) return "pc";
  if (["dozen", "dozens"].includes(normalized)) return "dozen";
  if (["serving", "servings"].includes(normalized)) return "serving";

  return normalized;
}

/** Converts kg, litres, and dozens to the base units stored in the database. */
function toBasePackage(size?: number | null, rawUnit?: string | null): Package | null {
  const unit = normalizePackageUnit(rawUnit);
  if (!unit) return null;

  if (!size || size <= 0) {
    // "Tk 399 per kg" is a complete price; "Tk 399, sold in g" is not.
    if (unit === "kg" || unit === "l") return { size: 1000, unit: unit === "kg" ? "g" : "ml" };
    if (unit === "dozen") return { size: 12, unit: "pc" };
    return null;
  }

  if (unit === "kg") return { size: size * 1000, unit: "g" };
  if (unit === "l") return { size: size * 1000, unit: "ml" };
  if (unit === "dozen") return { size: size * 12, unit: "pc" };
  return { size, unit };
}

export function packageFromText(text: string): Package | null {
  const match = text.match(
    /(\d+(?:\.\d+)?)\s*(kgs?|kilograms?|gms?|grams?|g|ml|ltr|lit(?:er|re)s?|l|pcs?|pieces?|eggs?|dozens?)(?![a-z])/i
  );
  if (match) return toBasePackage(Number(match[1]), match[2]);

  return /(?:\bper\s*|\/\s*)kg\b/i.test(text) ? { size: 1000, unit: "g" } : null;
}

function resolvePackage(input: PackageInput): Package | null {
  const stated = toBasePackage(input.packageSize, input.packageUnit);
  const named = packageFromText(input.name);

  if (input.category === "egg") {
    if (stated?.unit === "pc") return stated;
    if (input.packageSize && !input.packageUnit) return { size: input.packageSize, unit: "pc" };
    return named?.unit === "pc" ? named : stated;
  }

  // "1 pc" of an 800g chicken is only comparable by weight.
  if (named?.unit === "g" && stated?.unit !== "g") return named;
  return stated ?? named;
}

/** Derives comparable prices. Leaves them empty when the package is unknown instead of guessing. */
export function normalizePackagePrice(input: PackageInput): PackagePricing {
  const resolved = resolvePackage(input);
  if (!resolved) {
    return {
      packageSize: null,
      packageUnit: null,
      normalizedPricePerKg: null,
      normalizedPricePerUnit: null,
    };
  }

  const { size, unit } = resolved;
  const kilograms =
    unit === "g"
      ? size / 1000
      : unit === "ml" && input.category === "dairy"
        ? (size / 1000) * MILK_KG_PER_LITRE
        : null;

  return {
    packageSize: Math.round(size),
    packageUnit: unit,
    normalizedPricePerKg: kilograms ? Math.round(input.price / kilograms) : null,
    normalizedPricePerUnit: unit === "pc" ? Math.round(input.price / size) : null,
  };
}

export type ComparablePrice = {
  price: number;
  category: string | null;
  normalizedPricePerKg: number | null;
  normalizedPricePerUnit: number | null;
};

function priceBasis(product: ComparablePrice) {
  if (product.normalizedPricePerKg) return { rank: 0, value: product.normalizedPricePerKg };
  if (product.normalizedPricePerUnit) return { rank: 1, value: product.normalizedPricePerUnit };
  return { rank: 2, value: product.price };
}

/** Sorts within each basis, so a per-piece price is never ranked against a per-kg price. */
export function compareByPrice(a: ComparablePrice, b: ComparablePrice, direction: 1 | -1 = 1) {
  const first = priceBasis(a);
  const second = priceBasis(b);
  return first.rank - second.rank || (first.value - second.value) * direction;
}

/** Picks the cheapest product per category and basis, when there is something to compare it with. */
export function bestValueIds(products: (ComparablePrice & { id: string })[]) {
  const groups = new Map<string, (ComparablePrice & { id: string })[]>();

  for (const product of products) {
    const { rank } = priceBasis(product);
    if (!product.category || rank === 2) continue;
    const key = `${product.category}:${rank}`;
    groups.set(key, [...(groups.get(key) ?? []), product]);
  }

  return new Set(
    [...groups.values()]
      .filter((group) => group.length > 1)
      .map((group) => group.sort((a, b) => compareByPrice(a, b))[0].id)
  );
}
