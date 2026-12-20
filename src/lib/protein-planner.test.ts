import { describe, expect, it } from "vitest";
import { calculateProteinTarget, toDailyBudget } from "@/lib/nutrition";
import { generateProteinPlan } from "@/lib/protein-planner";
import { defaultPlannerInput } from "@/lib/protein-planner-url";
import type { PlannerProduct, ProteinPlannerInput } from "@/types/protein-planner";

function product(
  id: string,
  name: string,
  category: string,
  perKg: number | null,
  perUnit: number | null,
  isOrganic = false
): PlannerProduct {
  return {
    id,
    name,
    vendor: "Test vendor",
    price: perKg ?? perUnit ?? 0,
    url: "https://example.com",
    category,
    normalizedPricePerKg: perKg,
    normalizedPricePerUnit: perUnit,
    isOrganic,
    inStock: true,
  };
}

const products = [
  product("organic", "Organic Chicken", "chicken", 450, null, true),
  product("broiler", "Broiler Chicken", "chicken", 300, null),
  product("egg", "Eggs", "egg", null, 14),
  product("fish", "Rui Fish", "fish", 400, null),
  product("dal", "Masoor Dal", "lentil", 130, null),
];

const plan = (overrides: Partial<ProteinPlannerInput> = {}, list = products) =>
  generateProteinPlan({ ...defaultPlannerInput, ...overrides }, list);

describe("targets and budget", () => {
  it("uses g/kg by goal with a minimum", () => {
    expect(calculateProteinTarget({ ...defaultPlannerInput, weightKg: 70, goal: "muscle_gain" })).toBe(126);
    expect(calculateProteinTarget({ ...defaultPlannerInput, weightKg: 40, goal: "basic_health" })).toBe(50);
    expect(
      calculateProteinTarget({ ...defaultPlannerInput, gender: "female", weightKg: 40, goal: "basic_health" })
    ).toBe(45);
  });

  it("converts budgets to daily amounts", () => {
    expect(toDailyBudget(300, "daily")).toBe(300);
    expect(toDailyBudget(700, "weekly")).toBe(100);
    expect(toDailyBudget(3000, "monthly")).toBe(100);
  });
});

describe("plan generation", () => {
  it("meets the default target within budget in every mode", () => {
    const result = plan();
    for (const option of result.planOptions) {
      expect(option.totalCostPerDay).toBeLessThanOrEqual(result.budgetPerDay);
      expect(option.proteinGap).toBeLessThanOrEqual(5);
    }
  });

  it("makes cheapest cost no more than premium", () => {
    const [balanced, cheapest, premium] = plan().planOptions;
    expect(balanced.mode).toBe("balanced");
    expect(cheapest.totalCostPerDay).toBeLessThanOrEqual(premium.totalCostPerDay);
  });

  it("caps a food category across all its products", () => {
    const result = plan({ goal: "muscle_gain", weightKg: 90, budgetAmount: 1000 });
    for (const option of result.planOptions) {
      const chicken = option.selectedItems
        .filter((item) => item.category === "chicken")
        .reduce((sum, item) => sum + item.quantity, 0);
      expect(chicken).toBeLessThanOrEqual(350);
    }
  });

  it("falls back to estimated prices when no product exists, and says so", () => {
    const result = plan({}, []);
    expect(result.selectedItems.length).toBeGreaterThan(0);
    expect(result.selectedItems.every((item) => item.source === "estimated_market")).toBe(true);
    expect(result.warnings.join(" ")).toMatch(/typical market prices/);
  });

  it("does not use estimates for categories that have live products", () => {
    const result = plan({ preferredCategories: ["chicken"] });
    expect(result.selectedItems.every((item) => item.source === "scraped_product")).toBe(true);
  });

  it("never fills an organic-only plan with estimates", () => {
    const result = plan({ organicOnly: true }, []);
    expect(result.selectedItems).toHaveLength(0);
  });

  it("asks for a category when none is selected", () => {
    const result = plan({ preferredCategories: [] });
    expect(result.warnings.join(" ")).toMatch(/Select at least one food category/);
  });

  it("reports a shortfall on a tiny budget instead of exceeding it", () => {
    const result = plan({ budgetAmount: 50 });
    expect(result.totalCostPerDay).toBeLessThanOrEqual(50);
    expect(result.proteinGap).toBeGreaterThan(5);
  });
});
