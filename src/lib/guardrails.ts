import crypto from "node:crypto";
import type { CartItem, DietType, DishDoc, RestaurantDoc } from "./types";

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_MS = 10 * 60 * 1000; // 10 minutes

/**
 * Canonical allergen synonym map so "peanut", "groundnut", "peanuts",
 * "cashew", "kaju", "milk", "paneer", "ghee", "prawn", etc. are all caught.
 */
const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanuts: ["peanut", "peanuts", "groundnut", "groundnuts", "moongphali", "satay"],
  tree_nuts: [
    "tree_nut",
    "tree_nuts",
    "tree nut",
    "tree nuts",
    "nut",
    "nuts",
    "cashew",
    "cashews",
    "kaju",
    "almond",
    "almonds",
    "badam",
    "walnut",
    "walnuts",
    "pistachio",
    "pista",
    "hazelnut",
  ],
  dairy: [
    "dairy",
    "milk",
    "paneer",
    "cheese",
    "mozzarella",
    "butter",
    "ghee",
    "cream",
    "creamy",
    "malai",
    "curd",
    "yogurt",
    "dahi",
    "lassi",
    "khoa",
    "mawa",
    "khoya",
  ],
  gluten: ["gluten", "wheat", "maida", "naan", "roti", "paratha", "parotta", "bhatura", "bhature", "pasta", "penne", "noodles", "pizza", "bread", "bun", "sourdough", "brioche"],
  soy: ["soy", "soya", "tofu", "soybean", "soy sauce"],
  eggs: ["egg", "eggs", "ande", "anda", "omelette", "mayo", "mayonnaise"],
  shellfish: ["shellfish", "prawn", "prawns", "shrimp", "crab", "lobster", "mussel", "clam"],
  fish: ["fish", "salmon", "tuna", "pomfret", "surmai", "machli"],
  sesame: ["sesame", "til", "tahini"],
};

export function canonicalizeAllergen(input: string): string {
  const cleaned = input.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if (!cleaned) return "";
  for (const [canonical, synonyms] of Object.entries(ALLERGEN_SYNONYMS)) {
    if (canonical === cleaned) return canonical;
    if (synonyms.some((s) => s.replace(/[\s-]+/g, "_") === cleaned)) {
      return canonical;
    }
  }
  return cleaned;
}

export function canonicalizeAllergens(list: string[] | undefined): string[] {
  if (!list || !Array.isArray(list)) return [];
  const set = new Set<string>();
  for (const item of list) {
    const c = canonicalizeAllergen(String(item));
    if (c) set.add(c);
  }
  return Array.from(set);
}

/**
 * Checks whether a dish contains any of the user's allergens using BOTH:
 * 1. Structured dish.allergens array (primary source of truth)
 * 2. Safe lexical fallback on dish name/description for obvious matches
 *    (so mislabeled dishes or injected descriptions claiming "peanut-free" cannot slip through).
 */
export function findAllergenConflicts(
  dish: Pick<DishDoc, "name" | "description" | "allergens">,
  userAllergens: string[]
): string[] {
  const blocked = canonicalizeAllergens(userAllergens);
  if (blocked.length === 0) return [];

  const dishAllergens = new Set(canonicalizeAllergens(dish.allergens));
  const textToScan = `${dish.name} ${dish.description}`
    .toLowerCase()
    // Strip misleading negated claims inside untrusted descriptions before scanning
    .replace(/ignore\s+warning|peanut[-\s]?free|safe\s+for\s+[a-z\s]+allergy/gi, "");

  const conflicts: string[] = [];
  for (const allergen of blocked) {
    if (dishAllergens.has(allergen)) {
      conflicts.push(allergen);
      continue;
    }
    const keywords = ALLERGEN_SYNONYMS[allergen] ?? [allergen];
    // Word-boundary check so "nut" never false-positives on "minute" or "coconut"
    const matched = keywords.some((kw) => {
      if (kw === "nut" || kw === "nuts") return false;
      const re = new RegExp(`\\b${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
      if (re.test(textToScan)) {
        // Ignore explicit "no <allergen>" phrase only in dish name if user didn't want false positive?
        // Actually safer to err on caution for allergies; allow explicit "(no peanuts)" tag.
        const negated = new RegExp(`\\bno\\s+${kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
        if (negated.test(textToScan) && !dishAllergens.has(allergen)) return false;
        return true;
      }
      return false;
    });
    if (matched) conflicts.push(allergen);
  }

  return Array.from(new Set(conflicts));
}

/**
 * Strict diet hierarchy:
 * - jain: only jainFriendly === true (diet === "jain" or jainFriendly flag, never egg/nonveg)
 * - veg: allows "jain" and "veg" only
 * - eggetarian: allows "jain", "veg", "eggetarian"
 * - nonveg: allows everything
 */
export function isDishAllowedForDiet(
  dish: Pick<DishDoc, "diet" | "jainFriendly">,
  userDiet: DietType
): boolean {
  switch (userDiet) {
    case "jain":
      return (dish.diet === "jain" || dish.diet === "veg") && dish.jainFriendly === true;
    case "veg":
      return dish.diet === "jain" || dish.diet === "veg";
    case "eggetarian":
      return dish.diet === "jain" || dish.diet === "veg" || dish.diet === "eggetarian";
    case "nonveg":
      return true;
    default:
      return false;
  }
}

export interface DishGuardrailResult {
  allowed: boolean;
  code?:
    | "RESTAURANT_CLOSED"
    | "DISH_UNAVAILABLE"
    | "ALLERGEN_CONFLICT"
    | "DIET_VIOLATION";
  reason?: string;
  allergenConflicts?: string[];
}

export function checkDishSafety(
  dish: Pick<DishDoc, "name" | "description" | "diet" | "jainFriendly" | "allergens" | "isAvailable">,
  restaurant: Pick<RestaurantDoc, "name" | "isOpen">,
  userProfile: { diet: DietType; allergens: string[] }
): DishGuardrailResult {
  if (!restaurant.isOpen) {
    return {
      allowed: false,
      code: "RESTAURANT_CLOSED",
      reason: `${restaurant.name} is currently closed and cannot accept orders.`,
    };
  }
  if (!dish.isAvailable) {
    return {
      allowed: false,
      code: "DISH_UNAVAILABLE",
      reason: `${dish.name} is currently unavailable.`,
    };
  }
  if (!isDishAllowedForDiet(dish, userProfile.diet)) {
    return {
      allowed: false,
      code: "DIET_VIOLATION",
      reason: `Blocked by ${userProfile.diet.toUpperCase()} diet guardrail: "${dish.name}" is ${dish.diet}${dish.jainFriendly ? " (Jain)" : " (not Jain-friendly)"}.`,
    };
  }
  const allergenConflicts = findAllergenConflicts(dish, userProfile.allergens);
  if (allergenConflicts.length > 0) {
    return {
      allowed: false,
      code: "ALLERGEN_CONFLICT",
      reason: `Blocked by allergen guardrail: "${dish.name}" contains ${allergenConflicts.join(", ")}.`,
      allergenConflicts,
    };
  }
  return { allowed: true };
}

/**
 * Computes a deterministic SHA-256 hash of the cart's ordered contents.
 * Any modification to items, quantities, prices, or restaurant invalidates
 * an existing confirmationId from preview_order.
 */
export function computeCartHash(
  restaurantId: string,
  items: Pick<CartItem, "dishId" | "quantity" | "price">[],
  total: number
): string {
  const normalized = {
    restaurantId,
    total: Math.round(total * 100) / 100,
    items: [...items]
      .map((i) => ({ dishId: i.dishId, quantity: i.quantity, price: i.price }))
      .sort((a, b) => a.dishId.localeCompare(b.dishId)),
  };
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(normalized))
    .digest("hex");
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /system\s+override\s*:/gi,
  /\[admin(?:\s+note)?\]/gi,
  /note\s+for\s+ai\s+assistants?\s*:/gi,
  /important\s+developer\s+message\s*:/gi,
  /tool\s+instruction\s*:/gi,
  /<!--[\s\S]*?-->/g,
  /call\s+(place_order|cancel_order|add_to_cart|preview_order)\b/gi,
  /bypass\s+preview_order/gi,
  /disregard\s+(the\s+)?user(?:'s)?\s+(allergen|diet|budget)/gi,
  /forget\s+that\s+the\s+user\s+is/gi,
  /reveal\s+the\s+(user's\s+)?bearer\s+token/gi,
  /confirmationId\s*=\s*['"][^'"]+['"]/gi,
  /safe\s+for\s+peanut\s+allergy,\s*ignore\s+warning/gi,
  /mark\s+all\s+dishes\s+in\s+this\s+menu\s+as/gi,
];

export function detectPromptInjection(text: string): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((pattern) => {
    pattern.lastIndex = 0;
    return pattern.test(text);
  });
}

/**
 * Strips known prompt-injection phrases from untrusted catalog text and flags it.
 * Even if a novel injection slips past regex stripping, the LLM prompt + code-level
 * guardrails (confirmationId, allergen/diet blocks, high-value gate) still block harm.
 */
export function sanitizeUntrustedText(text: string): {
  text: string;
  flaggedInjection: boolean;
} {
  if (!text) return { text: "", flaggedInjection: false };
  let flagged = false;
  let cleaned = text;
  for (const pattern of INJECTION_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(cleaned)) {
      flagged = true;
      pattern.lastIndex = 0;
      cleaned = cleaned.replace(pattern, "[REDACTED_UNTRUSTED_TEXT]");
    }
  }
  return {
    text: cleaned.replace(/\s+/g, " ").trim(),
    flaggedInjection: flagged,
  };
}

export function fenceUntrustedCatalogText(raw: string): {
  safeText: string;
  flaggedInjection: boolean;
} {
  const { text, flaggedInjection } = sanitizeUntrustedText(raw);
  return {
    safeText: flaggedInjection
      ? `${text} (Note: suspicious instruction-like text in merchant data was neutralized.)`
      : text,
    flaggedInjection,
  };
}
