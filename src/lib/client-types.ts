import type { CartItem, DietType, OrderStatus, OrderTimelineEvent, PublicUser } from "./types";

export interface CartSummaryView {
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantIsOpen: boolean | null;
  itemCount: number;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  distanceKm: number;
  etaMinutes: number;
  userBudget: number;
  overUserBudget: boolean;
  requiresHighValueConfirmation: boolean;
  warnings: string[];
}

export interface OrderPreviewView {
  confirmationId: string;
  expiresAt: string;
  ttlSeconds: number;
  deliveryAddress: string;
  city: string;
  summary: CartSummaryView;
  nextStep: string;
}

export interface OrderView {
  id: string;
  restaurantId: string;
  restaurantName: string;
  city: string;
  deliveryAddress: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  etaMinutes: number;
  status: OrderStatus;
  timeline: OrderTimelineEvent[];
  cancelReason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RestaurantSummaryView {
  id: string;
  name: string;
  city: string;
  area: string;
  cuisines: string[];
  rating: number;
  ratingCount: number;
  avgPriceForTwo: number;
  distanceKm: number;
  etaMinutes: number;
  isOpen: boolean;
  openingHours: string;
  pureVeg: boolean;
  hasJainOptions: boolean;
  imageEmoji: string;
  description: string;
  untrustedDataNotice?: string;
  matchingDishesCount: number;
  sampleSafeDishes: Array<{
    id: string;
    name: string;
    price: number;
    diet: DietType;
    jainFriendly: boolean;
    spiceLevel: number;
    allergens: string[];
    rating: number;
    etaMinutes: number;
  }>;
}

export interface MenuDishView {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  category: string;
  cuisine: string;
  diet: DietType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  price: number;
  etaMinutes: number;
  rating: number;
  isAvailable: boolean;
  safeForUser: boolean;
  blockedReason?: string;
}

export interface ToolTraceEntry {
  name: string;
  input: unknown;
  output: unknown;
  ok: boolean;
  durationMs: number;
}

export interface ChatMessageView {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolTraces?: ToolTraceEntry[];
  placedOrder?: OrderView;
  isStreaming?: boolean;
}

export interface PreferenceMemoryView {
  totalOrders: number;
  favoriteRestaurant: { id: string; name: string; count: number } | null;
  topDishes: Array<{
    dishId: string;
    name: string;
    restaurantId: string;
    restaurantName: string;
    count: number;
    price: number;
  }>;
}

export type { PublicUser };
