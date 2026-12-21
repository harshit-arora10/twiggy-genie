import { MongoClient, type Collection, type Db } from "mongodb";
import type {
  AuthTokenDoc,
  CartDoc,
  DishDoc,
  GroupOrderDoc,
  OrderConfirmationDoc,
  OrderDoc,
  RestaurantDoc,
  UserDoc,
} from "./types";

const globalForMongo = globalThis as unknown as {
  _twiggyMongoClientPromise?: Promise<MongoClient>;
  _twiggyDb?: Db;
  _twiggyIndexesReady?: boolean;
};

let testDbOverride: Db | null = null;

/**
 * Used exclusively by automated tests to plug in mongodb-memory-server.
 */
export function setTestDb(db: Db | null): void {
  testDbOverride = db;
  globalForMongo._twiggyIndexesReady = false;
}

export function isMongoConfigured(): boolean {
  return Boolean(testDbOverride || process.env.MONGODB_URI);
}

export async function getDb(): Promise<Db> {
  if (testDbOverride) {
    if (!globalForMongo._twiggyIndexesReady) {
      await ensureIndexes(testDbOverride);
      globalForMongo._twiggyIndexesReady = true;
    }
    return testDbOverride;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI environment variable is not set. Add your MongoDB Atlas connection string to .env.local or Vercel Environment Variables."
    );
  }

  if (!globalForMongo._twiggyMongoClientPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 8000,
    });
    globalForMongo._twiggyMongoClientPromise = client.connect();
  }

  const client = await globalForMongo._twiggyMongoClientPromise;
  const dbName = process.env.MONGODB_DB_NAME || "twiggy_genie";
  const db = client.db(dbName);

  if (!globalForMongo._twiggyIndexesReady) {
    await ensureIndexes(db);
    globalForMongo._twiggyIndexesReady = true;
  }

  return db;
}

async function ensureIndexes(db: Db): Promise<void> {
  await Promise.all([
    db.collection<UserDoc>("users").createIndex({ email: 1 }, { unique: true }),
    db
      .collection<AuthTokenDoc>("auth_tokens")
      .createIndex({ tokenHash: 1 }, { unique: true }),
    db
      .collection<AuthTokenDoc>("auth_tokens")
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection<CartDoc>("carts").createIndex({ userId: 1 }, { unique: true }),
    db
      .collection<OrderDoc>("orders")
      .createIndex({ userId: 1, createdAt: -1 }),
    db
      .collection<OrderConfirmationDoc>("confirmations")
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db
      .collection<OrderConfirmationDoc>("confirmations")
      .createIndex({ userId: 1, createdAt: -1 }),
    db.collection<RestaurantDoc>("restaurants").createIndex({ id: 1 }, { unique: true }),
    db.collection<DishDoc>("dishes").createIndex({ id: 1 }, { unique: true }),
    db.collection<DishDoc>("dishes").createIndex({ restaurantId: 1 }),
  ]);
}

export async function collections(): Promise<{
  users: Collection<UserDoc>;
  authTokens: Collection<AuthTokenDoc>;
  carts: Collection<CartDoc>;
  orders: Collection<OrderDoc>;
  confirmations: Collection<OrderConfirmationDoc>;
  groupOrders: Collection<GroupOrderDoc>;
  restaurants: Collection<RestaurantDoc>;
  dishes: Collection<DishDoc>;
}> {
  const db = await getDb();
  return {
    users: db.collection<UserDoc>("users"),
    authTokens: db.collection<AuthTokenDoc>("auth_tokens"),
    carts: db.collection<CartDoc>("carts"),
    orders: db.collection<OrderDoc>("orders"),
    confirmations: db.collection<OrderConfirmationDoc>("confirmations"),
    groupOrders: db.collection<GroupOrderDoc>("group_orders"),
    restaurants: db.collection<RestaurantDoc>("restaurants"),
    dishes: db.collection<DishDoc>("dishes"),
  };
}
