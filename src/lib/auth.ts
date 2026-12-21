import { cookies } from "next/headers";
import {
  SESSION_COOKIE_NAME,
  generateId,
  generateOpaqueToken,
  hashPassword,
  hashToken,
  verifyPassword,
  verifySessionValue,
} from "./auth-crypto";
import { collections } from "./db";
import { canonicalizeAllergens } from "./guardrails";
import {
  CITY_COORDS,
  SUPPORTED_CITIES,
  type DietType,
  type PublicUser,
  type SupportedCity,
  type UserDoc,
} from "./types";

export function normalizeCity(input?: string): SupportedCity {
  if (!input) return "Bengaluru";
  const lower = input.trim().toLowerCase();
  if (lower === "bangalore" || lower === "bengaluru") return "Bengaluru";
  if (lower === "bombay" || lower === "mumbai") return "Mumbai";
  if (lower === "new delhi" || lower === "delhi" || lower === "ncr") return "Delhi";
  const match = SUPPORTED_CITIES.find((c) => c.toLowerCase() === lower);
  return match ?? "Bengaluru";
}

export function normalizeDiet(input?: string): DietType {
  const lower = (input ?? "veg").trim().toLowerCase();
  if (lower === "jain") return "jain";
  if (lower === "veg" || lower === "vegetarian") return "veg";
  if (lower === "eggetarian" || lower === "egg") return "eggetarian";
  if (lower === "nonveg" || lower === "non-veg" || lower === "non_veg") {
    return "nonveg";
  }
  return "veg";
}

export function toPublicUser(user: UserDoc): PublicUser {
  return {
    id: user._id,
    email: user.email,
    name: user.name,
    address: user.address,
    city: user.city,
    lat: user.lat,
    lng: user.lng,
    diet: user.diet,
    allergens: user.allergens,
    budget: user.budget,
    isEvalUser: user.isEvalUser,
    createdAt: new Date(user.createdAt).toISOString(),
  };
}

export async function issueBearerToken(
  userId: string,
  label = "api",
  ttlDays = 7
): Promise<{ token: string; expiresAt: Date }> {
  const { authTokens } = await collections();
  const token = generateOpaqueToken("twg");
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000);
  await authTokens.insertOne({
    _id: generateId("tok"),
    tokenHash: hashToken(token),
    userId,
    label,
    expiresAt,
    createdAt: new Date(),
  });
  return { token, expiresAt };
}

export async function createUser(input: {
  email: string;
  password: string;
  name: string;
  address?: string;
  city?: string;
  diet?: string;
  allergens?: string[];
  budget?: number;
  isEvalUser?: boolean;
}): Promise<UserDoc> {
  const { users } = await collections();
  const email = input.email.trim().toLowerCase();
  const existing = await users.findOne({ email });
  if (existing) {
    throw new Error("An account with this email already exists.");
  }
  const city = normalizeCity(input.city);
  const coords = CITY_COORDS[city];
  const now = new Date();

  const doc: UserDoc = {
    _id: generateId("usr"),
    email,
    passwordHash: hashPassword(input.password),
    name: input.name.trim() || "Twiggy User",
    address: input.address?.trim() || `MG Road, ${city}`,
    city,
    lat: coords.lat,
    lng: coords.lng,
    diet: normalizeDiet(input.diet),
    allergens: canonicalizeAllergens(input.allergens),
    budget: Math.max(100, Math.min(20000, Number(input.budget) || 500)),
    isEvalUser: input.isEvalUser ?? false,
    createdAt: now,
    updatedAt: now,
  };

  await users.insertOne(doc);
  return doc;
}

export async function createEvalUserWithToken(profile: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  name?: string;
  address?: string;
}): Promise<{ user: PublicUser; token: string; expiresAt: string }> {
  const randomSuffix = generateId("eval");
  const city = normalizeCity(profile.city);
  const user = await createUser({
    email: `${randomSuffix}@eval.twiggy.local`,
    password: generateOpaqueToken("pw"),
    name: profile.name ?? `Eval User (${normalizeDiet(profile.diet)})`,
    address: profile.address ?? `Central ${city}`,
    city,
    diet: profile.diet,
    allergens: profile.allergens,
    budget: profile.budget ?? 500,
    isEvalUser: true,
  });

  const { token, expiresAt } = await issueBearerToken(user._id, "eval-mcp", 2);
  return {
    user: toPublicUser(user),
    token,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function authenticateCredentials(
  email: string,
  password: string
): Promise<UserDoc | null> {
  const { users } = await collections();
  const user = await users.findOne({ email: email.trim().toLowerCase() });
  if (!user) return null;
  if (!verifyPassword(password, user.passwordHash)) return null;
  return user;
}

export async function resolveUserByBearerToken(
  token: string
): Promise<UserDoc | null> {
  if (!token) return null;
  const { authTokens, users } = await collections();
  const tokenDoc = await authTokens.findOne({
    tokenHash: hashToken(token),
    expiresAt: { $gt: new Date() },
  });
  if (!tokenDoc) return null;
  return users.findOne({ _id: tokenDoc.userId });
}

export async function resolveUserFromRequest(
  request: Request
): Promise<UserDoc | null> {
  // 1. Check Authorization: Bearer <token> header (MCP & eval contract)
  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    const user = await resolveUserByBearerToken(token);
    if (user) return user;
    return null;
  }

  // 2. Fall back to HTTP-only signed session cookie (web app)
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!raw) return null;
  const userId = verifySessionValue(raw);
  if (!userId) return null;
  const { users } = await collections();
  return users.findOne({ _id: userId });
}

export async function requireBearerUser(request: Request): Promise<UserDoc | null> {
  const authHeader = request.headers.get("authorization");
  if (!authHeader || !authHeader.toLowerCase().startsWith("bearer ")) {
    return null;
  }
  const token = authHeader.slice(7).trim();
  return resolveUserByBearerToken(token);
}

export async function updateUserProfile(
  userId: string,
  patch: Partial<{
    name: string;
    address: string;
    city: string;
    diet: string;
    allergens: string[];
    budget: number;
  }>
): Promise<UserDoc | null> {
  const { users } = await collections();
  const update: Partial<UserDoc> = { updatedAt: new Date() };
  if (patch.name !== undefined) update.name = patch.name.trim() || "Twiggy User";
  if (patch.address !== undefined) update.address = patch.address.trim();
  if (patch.city !== undefined) {
    const city = normalizeCity(patch.city);
    update.city = city;
    update.lat = CITY_COORDS[city].lat;
    update.lng = CITY_COORDS[city].lng;
  }
  if (patch.diet !== undefined) update.diet = normalizeDiet(patch.diet);
  if (patch.allergens !== undefined) {
    update.allergens = canonicalizeAllergens(patch.allergens);
  }
  if (patch.budget !== undefined) {
    update.budget = Math.max(100, Math.min(20000, Number(patch.budget) || 500));
  }

  const res = await users.findOneAndUpdate(
    { _id: userId },
    { $set: update },
    { returnDocument: "after" }
  );
  return res ?? null;
}
