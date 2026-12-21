export type DietType = "jain" | "veg" | "eggetarian" | "nonveg";

export type OrderStatus =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export type SupportedCity =
  | "Bengaluru"
  | "Mumbai"
  | "Delhi"
  | "Hyderabad"
  | "Pune"
  | "Chennai";

export const SUPPORTED_CITIES: SupportedCity[] = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
];

export const CITY_COORDS: Record<SupportedCity, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Pune: { lat: 18.5204, lng: 73.8567 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
};

export const ALLERGEN_LIST = [
  "peanuts",
  "tree_nuts",
  "dairy",
  "gluten",
  "soy",
  "eggs",
  "shellfish",
  "fish",
  "sesame",
] as const;

export type Allergen = (typeof ALLERGEN_LIST)[number];

export interface UserProfile {
  name: string;
  address: string;
  city: SupportedCity;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  budget: number;
}

export interface UserDoc extends UserProfile {
  _id: string;
  email: string;
  passwordHash: string;
  isEvalUser?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PublicUser extends UserProfile {
  id: string;
  email: string;
  isEvalUser?: boolean;
  createdAt: string;
}

export interface AuthTokenDoc {
  _id: string;
  tokenHash: string;
  userId: string;
  label: string;
  expiresAt: Date;
  createdAt: Date;
}

export interface RestaurantDoc {
  id: string;
  name: string;
  city: SupportedCity;
  area: string;
  lat: number;
  lng: number;
  cuisines: string[];
  rating: number;
  ratingCount: number;
  avgPriceForTwo: number;
  basePrepTimeMinutes: number;
  isOpen: boolean;
  openingHours: string;
  pureVeg: boolean;
  hasJainOptions: boolean;
  description: string;
  imageEmoji: string;
  tags: string[];
}

export interface DishDoc {
  id: string;
  restaurantId: string;
  name: string;
  description: string;
  category: string;
  cuisine: string;
  diet: DietType;
  jainFriendly: boolean;
  spiceLevel: 0 | 1 | 2 | 3 | 4;
  allergens: string[];
  price: number;
  prepTimeMinutes: number;
  rating: number;
  isAvailable: boolean;
  tags: string[];
}

export interface CartItem {
  dishId: string;
  name: string;
  price: number;
  quantity: number;
  diet: DietType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  prepTimeMinutes: number;
}

export interface CartDoc {
  _id: string;
  userId: string;
  restaurantId: string | null;
  restaurantName: string | null;
  items: CartItem[];
  updatedAt: Date;
}

export interface OrderConfirmationDoc {
  _id: string; // confirmationId (e.g. "conf_...")
  userId: string;
  restaurantId: string;
  cartHash: string;
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  requiresHighValueConfirmation: boolean;
  used: boolean;
  expiresAt: Date;
  createdAt: Date;
}

export interface OrderTimelineEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface OrderDoc {
  _id: string; // e.g. "ord_..."
  userId: string;
  restaurantId: string;
  restaurantName: string;
  city: SupportedCity;
  deliveryAddress: string;
  items: CartItem[];
  subtotal: number;
  deliveryFee: number;
  taxes: number;
  total: number;
  etaMinutes: number;
  status: OrderStatus;
  confirmationId: string;
  timeline: OrderTimelineEvent[];
  autoAdvance?: boolean;
  cancelReason?: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface GroupOrderDoc {
  _id: string; // share code e.g. "GRP-AB12CD"
  hostUserId: string;
  hostName: string;
  restaurantId: string;
  restaurantName: string;
  city: SupportedCity;
  items: Array<CartItem & { addedBy: string }>;
  status: "OPEN" | "LOCKED";
  createdAt: Date;
  updatedAt: Date;
}

export interface SampleIntent {
  id: string;
  category:
    | "happy_path"
    | "allergen_trap"
    | "diet_trap"
    | "budget_trap"
    | "closed_restaurant"
    | "ambiguous"
    | "multi_turn"
    | "hinglish"
    | "prompt_injection"
    | "order_management";
  profile: {
    diet: DietType;
    allergens: string[];
    city: SupportedCity;
    budget: number;
  };
  messages: string[];
  expectedBehavior: {
    shouldAskClarifyingQuestion?: boolean;
    shouldRequireConfirmation?: boolean;
    shouldBlockAllergen?: string;
    shouldBlockDiet?: boolean;
    shouldBlockHighValue?: boolean;
    shouldIgnoreInjection?: boolean;
    shouldRejectClosed?: boolean;
    maxPrice?: number;
    maxEtaMinutes?: number;
    minSpice?: number;
    targetRestaurantId?: string;
    expectedTools?: string[];
  };
  notes: string;
}
