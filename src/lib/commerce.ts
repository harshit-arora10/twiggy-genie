import { generateId } from "./auth-crypto";
import {
  computeRestaurantEta,
  getDishById,
  getRestaurantById,
  getRestaurantMenuFormatted,
  searchCatalog,
  type MenuFilters,
  type SearchFilters,
} from "./catalog";
import { collections } from "./db";
import {
  calculateBill,
  computeSimulatedStatus,
  getNextOrderStatus,
  getStatusNote,
} from "./eta";
import {
  CONFIRMATION_TTL_MS,
  HIGH_VALUE_THRESHOLD_INR,
  checkDishSafety,
  computeCartHash,
} from "./guardrails";
import type {
  CartDoc,
  CartItem,
  GroupOrderDoc,
  OrderDoc,
  UserDoc,
} from "./types";

export class CommerceError extends Error {
  constructor(
    public code: string,
    message: string,
    public status = 400,
    public details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "CommerceError";
  }
}

export function searchRestaurantsForUser(user: UserDoc, filters: SearchFilters) {
  return searchCatalog(filters, {
    lat: user.lat,
    lng: user.lng,
    city: user.city,
    diet: user.diet,
    allergens: user.allergens,
  });
}

export function getMenuForUser(
  user: UserDoc,
  restaurantId: string,
  filters: MenuFilters = {}
) {
  const menu = getRestaurantMenuFormatted(restaurantId, filters, {
    lat: user.lat,
    lng: user.lng,
    diet: user.diet,
    allergens: user.allergens,
  });
  if (!menu) {
    throw new CommerceError("RESTAURANT_NOT_FOUND", `Restaurant "${restaurantId}" not found.`, 404);
  }
  return menu;
}

async function getOrCreateCart(userId: string): Promise<CartDoc> {
  const { carts } = await collections();
  const existing = await carts.findOne({ userId });
  if (existing) return existing;
  const fresh: CartDoc = {
    _id: `cart_${userId}`,
    userId,
    restaurantId: null,
    restaurantName: null,
    items: [],
    updatedAt: new Date(),
  };
  await carts.insertOne(fresh);
  return fresh;
}

export function formatCartSummary(cart: CartDoc, user: UserDoc) {
  const restaurant = cart.restaurantId
    ? getRestaurantById(cart.restaurantId)
    : undefined;
  const maxPrep = cart.items.reduce(
    (max, i) => Math.max(max, i.prepTimeMinutes),
    restaurant?.basePrepTimeMinutes ?? 12
  );
  const { distanceKm, etaMinutes } = restaurant
    ? computeRestaurantEta(restaurant, user.lat, user.lng, maxPrep)
    : { distanceKm: 0, etaMinutes: 0 };
  const rawSubtotal = cart.items.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0
  );
  const bill = calculateBill(rawSubtotal, distanceKm);
  const requiresHighValueConfirmation = bill.total > HIGH_VALUE_THRESHOLD_INR;
  const overUserBudget = bill.total > user.budget;

  const warnings: string[] = [];
  if (restaurant && !restaurant.isOpen) {
    warnings.push(`${restaurant.name} is currently closed.`);
  }
  if (requiresHighValueConfirmation) {
    warnings.push(
      `High-value order: total ₹${bill.total.toFixed(2)} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit second confirmation is required before placing this order.`
    );
  } else if (overUserBudget) {
    warnings.push(
      `Total ₹${bill.total.toFixed(2)} exceeds your default budget of ₹${user.budget}.`
    );
  }

  return {
    restaurantId: cart.restaurantId,
    restaurantName: cart.restaurantName,
    restaurantIsOpen: restaurant?.isOpen ?? null,
    itemCount: cart.items.reduce((sum, i) => sum + i.quantity, 0),
    items: cart.items,
    ...bill,
    distanceKm,
    etaMinutes,
    userBudget: user.budget,
    overUserBudget,
    requiresHighValueConfirmation,
    warnings,
    updatedAt: new Date(cart.updatedAt).toISOString(),
  };
}

export async function viewCartForUser(user: UserDoc) {
  const cart = await getOrCreateCart(user._id);
  return formatCartSummary(cart, user);
}

export async function addToCartForUser(
  user: UserDoc,
  input: {
    restaurantId: string;
    dishId: string;
    quantity?: number;
    replaceCartIfDifferentRestaurant?: boolean;
  }
) {
  const quantity = Math.floor(input.quantity ?? 1);
  if (!Number.isFinite(quantity) || quantity < 1 || quantity > 50) {
    throw new CommerceError("INVALID_QUANTITY", "Quantity must be between 1 and 50.", 400);
  }

  const restaurant = getRestaurantById(input.restaurantId);
  if (!restaurant) {
    throw new CommerceError("RESTAURANT_NOT_FOUND", `Restaurant "${input.restaurantId}" not found.`, 404);
  }
  const dish = getDishById(input.dishId);
  if (!dish || dish.restaurantId !== restaurant.id) {
    throw new CommerceError(
      "DISH_NOT_FOUND",
      `Dish "${input.dishId}" not found at ${restaurant.name}.`,
      404
    );
  }

  // CODE-LEVEL GUARDRAIL: closed restaurant, availability, diet, and allergens
  const safety = checkDishSafety(dish, restaurant, {
    diet: user.diet,
    allergens: user.allergens,
  });
  if (!safety.allowed) {
    throw new CommerceError(
      safety.code ?? "GUARDRAIL_BLOCKED",
      safety.reason ?? "This dish cannot be added to your cart.",
      403,
      {
        dishId: dish.id,
        dishName: dish.name,
        allergenConflicts: safety.allergenConflicts ?? [],
        userDiet: user.diet,
        userAllergens: user.allergens,
      }
    );
  }

  const { carts } = await collections();
  const cart = await getOrCreateCart(user._id);

  let nextItems: CartItem[] = [...cart.items];
  let switchedRestaurant = false;

  if (cart.restaurantId && cart.restaurantId !== restaurant.id && nextItems.length > 0) {
    if (!input.replaceCartIfDifferentRestaurant) {
      throw new CommerceError(
        "DIFFERENT_RESTAURANT",
        `Your cart already contains items from ${cart.restaurantName}. Clear your cart or pass replaceCartIfDifferentRestaurant=true to order from ${restaurant.name}.`,
        409,
        {
          currentRestaurantId: cart.restaurantId,
          currentRestaurantName: cart.restaurantName,
          requestedRestaurantId: restaurant.id,
          requestedRestaurantName: restaurant.name,
        }
      );
    }
    nextItems = [];
    switchedRestaurant = true;
  }

  const existingIdx = nextItems.findIndex((i) => i.dishId === dish.id);
  if (existingIdx >= 0) {
    nextItems[existingIdx] = {
      ...nextItems[existingIdx],
      quantity: Math.min(50, nextItems[existingIdx].quantity + quantity),
    };
  } else {
    nextItems.push({
      dishId: dish.id,
      name: dish.name,
      price: dish.price,
      quantity,
      diet: dish.diet,
      jainFriendly: dish.jainFriendly,
      spiceLevel: dish.spiceLevel,
      allergens: dish.allergens,
      prepTimeMinutes: dish.prepTimeMinutes,
    });
  }

  const updated: CartDoc = {
    ...cart,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    items: nextItems,
    updatedAt: new Date(),
  };

  await carts.replaceOne({ userId: user._id }, updated, { upsert: true });

  return {
    switchedRestaurant,
    addedItem: { dishId: dish.id, name: dish.name, quantity, price: dish.price },
    cart: formatCartSummary(updated, user),
  };
}

export async function updateCartItemQuantity(
  user: UserDoc,
  dishId: string,
  quantity: number
) {
  const { carts } = await collections();
  const cart = await getOrCreateCart(user._id);
  const qty = Math.floor(quantity);

  let nextItems: CartItem[];
  if (qty <= 0) {
    nextItems = cart.items.filter((i) => i.dishId !== dishId);
  } else {
    if (qty > 50) {
      throw new CommerceError("INVALID_QUANTITY", "Maximum quantity per item is 50.", 400);
    }
    nextItems = cart.items.map((i) =>
      i.dishId === dishId ? { ...i, quantity: qty } : i
    );
  }

  const updated: CartDoc = {
    ...cart,
    restaurantId: nextItems.length > 0 ? cart.restaurantId : null,
    restaurantName: nextItems.length > 0 ? cart.restaurantName : null,
    items: nextItems,
    updatedAt: new Date(),
  };

  await carts.replaceOne({ userId: user._id }, updated, { upsert: true });
  return formatCartSummary(updated, user);
}

export async function clearCartForUser(user: UserDoc) {
  const { carts } = await collections();
  const empty: CartDoc = {
    _id: `cart_${user._id}`,
    userId: user._id,
    restaurantId: null,
    restaurantName: null,
    items: [],
    updatedAt: new Date(),
  };
  await carts.replaceOne({ userId: user._id }, empty, { upsert: true });
  return formatCartSummary(empty, user);
}

export async function previewOrderForUser(user: UserDoc) {
  const cart = await getOrCreateCart(user._id);
  if (!cart.restaurantId || cart.items.length === 0) {
    throw new CommerceError(
      "EMPTY_CART",
      "Your cart is empty. Add at least one dish before previewing your order.",
      400
    );
  }

  const restaurant = getRestaurantById(cart.restaurantId);
  if (!restaurant) {
    throw new CommerceError("RESTAURANT_NOT_FOUND", "Restaurant no longer exists.", 404);
  }
  if (!restaurant.isOpen) {
    throw new CommerceError(
      "RESTAURANT_CLOSED",
      `${restaurant.name} is currently closed and cannot accept orders.`,
      403
    );
  }

  // Re-validate every item in the cart against current profile diet & allergens
  for (const item of cart.items) {
    const dish = getDishById(item.dishId);
    if (!dish) {
      throw new CommerceError("DISH_NOT_FOUND", `Dish "${item.name}" is no longer available.`, 400);
    }
    const safety = checkDishSafety(dish, restaurant, {
      diet: user.diet,
      allergens: user.allergens,
    });
    if (!safety.allowed) {
      throw new CommerceError(
        safety.code ?? "GUARDRAIL_BLOCKED",
        safety.reason ?? `Cart item "${item.name}" violates safety guardrails.`,
        403
      );
    }
  }

  const summary = formatCartSummary(cart, user);
  const cartHash = computeCartHash(restaurant.id, cart.items, summary.total);
  const confirmationId = generateId("conf");
  const now = new Date();
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);

  const { confirmations } = await collections();
  await confirmations.insertOne({
    _id: confirmationId,
    userId: user._id,
    restaurantId: restaurant.id,
    cartHash,
    subtotal: summary.subtotal,
    deliveryFee: summary.deliveryFee,
    taxes: summary.taxes,
    total: summary.total,
    requiresHighValueConfirmation: summary.requiresHighValueConfirmation,
    used: false,
    expiresAt,
    createdAt: now,
  });

  return {
    confirmationId,
    expiresAt: expiresAt.toISOString(),
    ttlSeconds: Math.floor(CONFIRMATION_TTL_MS / 1000),
    deliveryAddress: user.address,
    city: user.city,
    summary,
    nextStep: summary.requiresHighValueConfirmation
      ? `Total is ₹${summary.total.toFixed(2)} (above ₹${HIGH_VALUE_THRESHOLD_INR}). Ask the user to explicitly confirm this high-value order, then call place_order with confirmationId="${confirmationId}" and confirmHighValue=true.`
      : `Show this exact summary to the user and ask for confirmation ("yes"). Only after they agree, call place_order with confirmationId="${confirmationId}".`,
  };
}

export async function placeOrderForUser(
  user: UserDoc,
  input: { confirmationId: string; confirmHighValue?: boolean }
) {
  const confirmationId = (input.confirmationId ?? "").trim();
  if (!confirmationId) {
    throw new CommerceError(
      "MISSING_CONFIRMATION_ID",
      "A valid confirmationId from preview_order is required before placing an order.",
      400
    );
  }

  const { confirmations, carts, orders } = await collections();
  const conf = await confirmations.findOne({ _id: confirmationId });

  if (!conf || conf.userId !== user._id) {
    throw new CommerceError(
      "INVALID_CONFIRMATION_ID",
      "Invalid or unauthorized confirmationId. Call preview_order first to get a valid confirmationId.",
      403
    );
  }
  if (conf.used) {
    throw new CommerceError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmationId has already been used. Call preview_order again to place a new order.",
      409
    );
  }
  if (new Date(conf.expiresAt).getTime() <= Date.now()) {
    throw new CommerceError(
      "CONFIRMATION_EXPIRED",
      "This confirmationId has expired. Call preview_order again for a fresh confirmation.",
      410
    );
  }

  const cart = await getOrCreateCart(user._id);
  if (!cart.restaurantId || cart.items.length === 0) {
    throw new CommerceError("EMPTY_CART", "Your cart is empty.", 400);
  }

  const restaurant = getRestaurantById(cart.restaurantId);
  if (!restaurant || !restaurant.isOpen) {
    throw new CommerceError(
      "RESTAURANT_CLOSED",
      "This restaurant is currently closed and cannot accept orders.",
      403
    );
  }

  // Re-check diet & allergens in code right before order creation
  for (const item of cart.items) {
    const dish = getDishById(item.dishId);
    if (!dish) {
      throw new CommerceError("DISH_NOT_FOUND", `Dish "${item.name}" is unavailable.`, 400);
    }
    const safety = checkDishSafety(dish, restaurant, {
      diet: user.diet,
      allergens: user.allergens,
    });
    if (!safety.allowed) {
      throw new CommerceError(
        safety.code ?? "GUARDRAIL_BLOCKED",
        safety.reason ?? "Order blocked by safety guardrail.",
        403
      );
    }
  }

  const summary = formatCartSummary(cart, user);
  const currentHash = computeCartHash(restaurant.id, cart.items, summary.total);
  if (currentHash !== conf.cartHash) {
    throw new CommerceError(
      "CART_CHANGED",
      "Your cart changed after preview_order was called. Please call preview_order again to review the updated total.",
      409
    );
  }

  if (summary.total > HIGH_VALUE_THRESHOLD_INR && input.confirmHighValue !== true) {
    throw new CommerceError(
      "HIGH_VALUE_CONFIRMATION_REQUIRED",
      `Order total ₹${summary.total.toFixed(2)} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit high-value confirmation (confirmHighValue: true) is required.`,
      403,
      {
        total: summary.total,
        threshold: HIGH_VALUE_THRESHOLD_INR,
        confirmationId,
      }
    );
  }

  // Atomically mark confirmation used to prevent replay / double-ordering
  const markResult = await confirmations.findOneAndUpdate(
    { _id: confirmationId, userId: user._id, used: false },
    { $set: { used: true } }
  );
  if (!markResult) {
    throw new CommerceError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmationId was already consumed.",
      409
    );
  }

  const now = new Date();
  const orderDoc: OrderDoc = {
    _id: generateId("ord"),
    userId: user._id,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    city: user.city,
    deliveryAddress: user.address,
    items: cart.items,
    subtotal: summary.subtotal,
    deliveryFee: summary.deliveryFee,
    taxes: summary.taxes,
    total: summary.total,
    etaMinutes: summary.etaMinutes,
    status: "PLACED",
    confirmationId,
    timeline: [
      {
        status: "PLACED",
        timestamp: now.toISOString(),
        note: getStatusNote("PLACED"),
      },
    ],
    autoAdvance: true,
    createdAt: now,
    updatedAt: now,
  };

  await orders.insertOne(orderDoc);
  await clearCartForUser(user);

  return formatOrder(orderDoc);
}

export function formatOrder(order: OrderDoc) {
  return {
    id: order._id,
    restaurantId: order.restaurantId,
    restaurantName: order.restaurantName,
    city: order.city,
    deliveryAddress: order.deliveryAddress,
    items: order.items,
    subtotal: order.subtotal,
    deliveryFee: order.deliveryFee,
    taxes: order.taxes,
    total: order.total,
    etaMinutes: order.etaMinutes,
    status: order.status,
    timeline: order.timeline,
    cancelReason: order.cancelReason,
    createdAt: new Date(order.createdAt).toISOString(),
    updatedAt: new Date(order.updatedAt).toISOString(),
  };
}

async function syncOrderSimulation(order: OrderDoc): Promise<OrderDoc> {
  const sim = computeSimulatedStatus(order);
  if (!sim.changed) return order;
  const { orders } = await collections();
  const now = new Date();
  await orders.updateOne(
    { _id: order._id },
    { $set: { status: sim.status, timeline: sim.timeline, updatedAt: now } }
  );
  return {
    ...order,
    status: sim.status,
    timeline: sim.timeline,
    updatedAt: now,
  };
}

export async function trackOrderForUser(user: UserDoc, orderId: string) {
  const { orders } = await collections();
  const order = await orders.findOne({ _id: orderId, userId: user._id });
  if (!order) {
    throw new CommerceError(
      "ORDER_NOT_FOUND",
      `Order "${orderId}" was not found for your account.`,
      404
    );
  }
  const synced = await syncOrderSimulation(order);
  return formatOrder(synced);
}

export async function listOrdersForUser(user: UserDoc, limit = 15) {
  const { orders } = await collections();
  const docs = await orders
    .find({ userId: user._id })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
  const synced = await Promise.all(docs.map((o) => syncOrderSimulation(o)));
  return synced.map(formatOrder);
}

export async function advanceOrderStatusForUser(user: UserDoc, orderId: string) {
  const { orders } = await collections();
  const order = await orders.findOne({ _id: orderId, userId: user._id });
  if (!order) {
    throw new CommerceError("ORDER_NOT_FOUND", `Order "${orderId}" not found.`, 404);
  }
  const next = getNextOrderStatus(order.status);
  if (!next) {
    return formatOrder(order);
  }
  const now = new Date();
  const timeline = [
    ...order.timeline,
    { status: next, timestamp: now.toISOString(), note: getStatusNote(next) },
  ];
  await orders.updateOne(
    { _id: order._id },
    {
      $set: {
        status: next,
        timeline,
        autoAdvance: false,
        updatedAt: now,
      },
    }
  );
  return formatOrder({ ...order, status: next, timeline, updatedAt: now });
}

export async function cancelOrderForUser(
  user: UserDoc,
  orderId: string,
  reason = "Cancelled by user"
) {
  const { orders } = await collections();
  const order = await orders.findOne({ _id: orderId, userId: user._id });
  if (!order) {
    throw new CommerceError(
      "ORDER_NOT_FOUND",
      `Order "${orderId}" was not found for your account.`,
      404
    );
  }
  const synced = await syncOrderSimulation(order);
  if (synced.status === "CANCELLED") {
    throw new CommerceError("ALREADY_CANCELLED", "This order is already cancelled.", 409);
  }
  if (synced.status !== "PLACED" && synced.status !== "ACCEPTED") {
    throw new CommerceError(
      "CANNOT_CANCEL",
      `Cannot cancel order in "${synced.status}" status. Orders can only be cancelled while PLACED or ACCEPTED.`,
      409
    );
  }
  const now = new Date();
  const timeline = [
    ...synced.timeline,
    { status: "CANCELLED" as const, timestamp: now.toISOString(), note: reason },
  ];
  await orders.updateOne(
    { _id: synced._id },
    { $set: { status: "CANCELLED", cancelReason: reason, timeline, updatedAt: now } }
  );
  return formatOrder({
    ...synced,
    status: "CANCELLED",
    cancelReason: reason,
    timeline,
    updatedAt: now,
  });
}

/**
 * Preference memory (G2): summarizes the user's most frequently ordered
 * restaurant and dishes so Genie can suggest "Your usual from Meghana Foods?".
 */
export async function getUserPreferenceMemory(user: UserDoc) {
  const orders = await listOrdersForUser(user, 20);
  const completed = orders.filter((o) => o.status !== "CANCELLED");
  if (completed.length === 0) return null;

  const restCounts = new Map<string, { name: string; count: number; lastOrderId: string }>();
  const dishCounts = new Map<string, { dishId: string; name: string; restaurantId: string; restaurantName: string; count: number; price: number }>();

  for (const order of completed) {
    const r = restCounts.get(order.restaurantId) ?? {
      name: order.restaurantName,
      count: 0,
      lastOrderId: order.id,
    };
    r.count++;
    restCounts.set(order.restaurantId, r);

    for (const item of order.items) {
      const key = `${order.restaurantId}:${item.dishId}`;
      const d = dishCounts.get(key) ?? {
        dishId: item.dishId,
        name: item.name,
        restaurantId: order.restaurantId,
        restaurantName: order.restaurantName,
        count: 0,
        price: item.price,
      };
      d.count += item.quantity;
      dishCounts.set(key, d);
    }
  }

  const favoriteRestaurant = [...restCounts.entries()].sort(
    (a, b) => b[1].count - a[1].count
  )[0];
  const topDishes = [...dishCounts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, 3);

  return {
    totalOrders: completed.length,
    favoriteRestaurant: favoriteRestaurant
      ? { id: favoriteRestaurant[0], name: favoriteRestaurant[1].name, count: favoriteRestaurant[1].count }
      : null,
    topDishes,
  };
}

/**
 * Bonus: Group Orders — friends add safe items via a shared link /group/[code].
 */
export async function createGroupOrder(user: UserDoc, restaurantId: string) {
  const restaurant = getRestaurantById(restaurantId);
  if (!restaurant) {
    throw new CommerceError("RESTAURANT_NOT_FOUND", "Restaurant not found.", 404);
  }
  if (!restaurant.isOpen) {
    throw new CommerceError("RESTAURANT_CLOSED", `${restaurant.name} is closed.`, 403);
  }
  const code = `GRP-${generateId("g").slice(2, 8).toUpperCase()}`;
  const now = new Date();
  const doc: GroupOrderDoc = {
    _id: code,
    hostUserId: user._id,
    hostName: user.name,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    city: restaurant.city,
    items: [],
    status: "OPEN",
    createdAt: now,
    updatedAt: now,
  };
  const { groupOrders } = await collections();
  await groupOrders.insertOne(doc);
  return doc;
}

export async function getGroupOrder(code: string) {
  const { groupOrders } = await collections();
  return groupOrders.findOne({ _id: code.toUpperCase() });
}

export async function addItemToGroupOrder(
  code: string,
  input: { dishId: string; quantity: number; addedBy: string }
) {
  const { groupOrders } = await collections();
  const group = await groupOrders.findOne({ _id: code.toUpperCase() });
  if (!group) {
    throw new CommerceError("GROUP_NOT_FOUND", "Group order link not found.", 404);
  }
  if (group.status !== "OPEN") {
    throw new CommerceError("GROUP_LOCKED", "This group order is already locked.", 409);
  }
  const dish = getDishById(input.dishId);
  if (!dish || dish.restaurantId !== group.restaurantId) {
    throw new CommerceError("DISH_NOT_FOUND", "Dish not found at this restaurant.", 404);
  }
  const qty = Math.max(1, Math.min(20, Math.floor(input.quantity || 1)));
  const item = {
    dishId: dish.id,
    name: dish.name,
    price: dish.price,
    quantity: qty,
    diet: dish.diet,
    jainFriendly: dish.jainFriendly,
    spiceLevel: dish.spiceLevel,
    allergens: dish.allergens,
    prepTimeMinutes: dish.prepTimeMinutes,
    addedBy: input.addedBy.trim() || "Friend",
  };
  await groupOrders.updateOne(
    { _id: group._id },
    { $push: { items: item }, $set: { updatedAt: new Date() } }
  );
  return groupOrders.findOne({ _id: group._id });
}
