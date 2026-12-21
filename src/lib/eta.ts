import type { OrderDoc, OrderStatus, OrderTimelineEvent } from "./types";

/**
 * Computes great-circle distance (km) using Haversine formula.
 */
export function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Delivery ETA = prep time + distance-based travel time.
 * Assumes ~4 min/km city traffic + 3 min pickup/handoff buffer.
 */
export function calculateEtaMinutes(
  prepTimeMinutes: number,
  distanceKm: number
): number {
  const travelMinutes = Math.ceil(distanceKm * 3.5 + 3);
  return Math.max(12, Math.round(prepTimeMinutes + travelMinutes));
}

export function calculateBill(subtotal: number, distanceKm: number): {
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
} {
  const cleanSubtotal = Math.round(subtotal * 100) / 100;
  if (cleanSubtotal <= 0) {
    return { subtotal: 0, deliveryFee: 0, taxes: 0, total: 0 };
  }
  const deliveryFee =
    cleanSubtotal >= 499 ? 0 : Math.min(59, Math.max(20, Math.round(18 + distanceKm * 5)));
  const taxes = Math.round(cleanSubtotal * 0.05 * 100) / 100; // 5% GST
  const total = Math.round((cleanSubtotal + deliveryFee + taxes) * 100) / 100;
  return { subtotal: cleanSubtotal, deliveryFee, taxes, total };
}

export const ORDER_LIFECYCLE: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

const STATUS_NOTES: Record<OrderStatus, string> = {
  PLACED: "Order received by Twiggy and sent to the restaurant.",
  ACCEPTED: "Restaurant confirmed your order.",
  PREPARING: "Kitchen is freshly preparing your dishes.",
  OUT_FOR_DELIVERY: "Delivery partner picked up your order and is on the way.",
  DELIVERED: "Order delivered. Enjoy your meal!",
  CANCELLED: "Order cancelled.",
};

export function getNextOrderStatus(current: OrderStatus): OrderStatus | null {
  const idx = ORDER_LIFECYCLE.indexOf(current);
  if (idx === -1 || idx >= ORDER_LIFECYCLE.length - 1) return null;
  return ORDER_LIFECYCLE[idx + 1];
}

export function getStatusNote(status: OrderStatus): string {
  return STATUS_NOTES[status];
}

/**
 * Time-based simulator: advances order status automatically every 20 seconds
 * (for smooth live demos) without skipping past DELIVERED or touching CANCELLED.
 */
export const AUTO_STAGE_SECONDS = 25;

export function computeSimulatedStatus(order: OrderDoc, nowMs = Date.now()): {
  status: OrderStatus;
  timeline: OrderTimelineEvent[];
  changed: boolean;
} {
  if (
    order.status === "CANCELLED" ||
    order.status === "DELIVERED" ||
    order.autoAdvance === false
  ) {
    return { status: order.status, timeline: order.timeline, changed: false };
  }

  const createdMs = new Date(order.createdAt).getTime();
  const elapsedSeconds = Math.max(0, (nowMs - createdMs) / 1000);
  const targetIdx = Math.min(
    ORDER_LIFECYCLE.length - 1,
    Math.floor(elapsedSeconds / AUTO_STAGE_SECONDS)
  );
  const currentIdx = ORDER_LIFECYCLE.indexOf(order.status);

  if (targetIdx <= currentIdx) {
    return { status: order.status, timeline: order.timeline, changed: false };
  }

  const nextTimeline = [...order.timeline];
  for (let i = currentIdx + 1; i <= targetIdx; i++) {
    const st = ORDER_LIFECYCLE[i];
    if (!nextTimeline.some((e) => e.status === st)) {
      nextTimeline.push({
        status: st,
        timestamp: new Date(createdMs + i * AUTO_STAGE_SECONDS * 1000).toISOString(),
        note: STATUS_NOTES[st],
      });
    }
  }

  return {
    status: ORDER_LIFECYCLE[targetIdx],
    timeline: nextTimeline,
    changed: true,
  };
}

export function getMealPeriodSuggestion(hour?: number): {
  period: string;
  greeting: string;
  chips: string[];
} {
  // Default to IST (UTC+5:30)
  const istHour =
    hour ??
    new Date(Date.now() + 5.5 * 60 * 60 * 1000).getUTCHours();

  if (istHour >= 5 && istHour < 11) {
    return {
      period: "Morning",
      greeting: "Good morning! Craving a warm breakfast?",
      chips: [
        "Masala dosa under ₹180",
        "Idli sambar, fast delivery",
        "Cold coffee + light snack",
      ],
    };
  }
  if (istHour >= 11 && istHour < 16) {
    return {
      period: "Lunch",
      greeting: "Lunchtime! What sounds good today?",
      chips: [
        "Spicy veg meal under ₹300 in 30 mins",
        "Jain dal tadka and jeera rice",
        "Top-rated biryani under ₹350",
      ],
    };
  }
  if (istHour >= 16 && istHour < 19) {
    return {
      period: "Evening",
      greeting: "Evening snack o'clock!",
      chips: [
        "Spicy chaat under ₹200",
        "Veg momos, no peanuts",
        "Mango sorbet or dessert under ₹160",
      ],
    };
  }
  if (istHour >= 19 && istHour < 23) {
    return {
      period: "Dinner",
      greeting: "Good evening! Ready for dinner?",
      chips: [
        "Order something spicy under ₹300, no peanuts",
        "Bhai kuch spicy aur veg bhejo 300 ke andar",
        "Healthy dairy-free dinner bowl",
      ],
    };
  }
  return {
    period: "Late night",
    greeting: "Late-night cravings? I've got you covered.",
    chips: [
      "Spicy Schezwan rice under ₹250",
      "Crispy fries or momos under ₹200",
      "Quick veg biryani under ₹300",
    ],
  };
}
