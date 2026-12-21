import "dotenv/config";
import dishesJson from "../data/dishes.json";
import restaurantsJson from "../data/restaurants.json";
import { collections } from "../src/lib/db";
import type { DishDoc, RestaurantDoc } from "../src/lib/types";

async function seed() {
  const restaurants = restaurantsJson as RestaurantDoc[];
  const dishes = dishesJson as DishDoc[];
  const cols = await collections();

  console.log(`Seeding ${restaurants.length} restaurants into MongoDB...`);
  if (restaurants.length > 0) {
    await cols.restaurants.bulkWrite(
      restaurants.map((r) => ({
        updateOne: {
          filter: { id: r.id },
          update: { $set: r },
          upsert: true,
        },
      }))
    );
  }

  console.log(`Seeding ${dishes.length} dishes into MongoDB...`);
  const chunkSize = 500;
  for (let i = 0; i < dishes.length; i += chunkSize) {
    const chunk = dishes.slice(i, i + chunkSize);
    await cols.dishes.bulkWrite(
      chunk.map((d) => ({
        updateOne: {
          filter: { id: d.id },
          update: { $set: d },
          upsert: true,
        },
      }))
    );
  }

  console.log("Seed complete!");
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
