"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Clock,
  Flame,
  Plus,
  Search,
  ShieldAlert,
  Star,
  X,
} from "lucide-react";
import type {
  CartSummaryView,
  MenuDishView,
  PublicUser,
  RestaurantSummaryView,
} from "@/lib/client-types";
import { SUPPORTED_CITIES } from "@/lib/types";

interface Props {
  user: PublicUser | null;
  onCartChange: (cart: CartSummaryView) => void;
}

export function RestaurantsBrowser({ user, onCartChange }: Props) {
  const [city, setCity] = useState<string>(user?.city ?? "Bengaluru");
  const [query, setQuery] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(false);
  const [maxPrice, setMaxPrice] = useState("");
  const [restaurants, setRestaurants] = useState<RestaurantSummaryView[]>([]);
  const [loading, setLoading] = useState(false);

  const [selectedRest, setSelectedRest] = useState<RestaurantSummaryView | null>(null);
  const [menuDishes, setMenuDishes] = useState<MenuDishView[]>([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "error"; text: string } | null>(null);

  useEffect(() => {
    if (user?.city) setCity(user.city);
  }, [user?.city]);

  const fetchRestaurants = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ city, limit: "20" });
      if (query.trim()) params.set("q", query.trim());
      if (onlyOpen) params.set("onlyOpen", "true");
      if (maxPrice) params.set("maxPrice", maxPrice);
      const res = await fetch(`/api/restaurants?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setRestaurants(data.restaurants ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, [city, query, onlyOpen, maxPrice]);

  useEffect(() => {
    const t = setTimeout(fetchRestaurants, 180);
    return () => clearTimeout(t);
  }, [fetchRestaurants]);

  const openMenu = async (rest: RestaurantSummaryView) => {
    setSelectedRest(rest);
    setMenuLoading(true);
    setNotice(null);
    try {
      const res = await fetch(`/api/restaurants/${rest.id}/menu?includeUnsafe=true`);
      if (res.ok) {
        const data = await res.json();
        setMenuDishes(data.dishes ?? []);
      }
    } finally {
      setMenuLoading(false);
    }
  };

  const handleAdd = async (restaurantId: string, dishId: string) => {
    setNotice(null);
    const res = await fetch("/api/cart", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        restaurantId,
        dishId,
        quantity: 1,
        replaceCartIfDifferentRestaurant: true,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setNotice({
        type: "error",
        text: data.error?.message || "Blocked by guardrail.",
      });
      return;
    }
    onCartChange(data.cart);
    setNotice({
      type: "ok",
      text: `Added "${data.addedItem.name}" to your cart.`,
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 rounded-2xl border border-stone-200 bg-white p-3 shadow-xs">
        <div className="relative flex-1 min-w-[180px]">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-stone-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search spicy, biryani, dosa, paneer..."
            className="w-full rounded-xl border border-stone-200 py-2 pl-9 pr-3 text-sm focus:border-[#FC8019] focus:outline-none"
          />
        </div>
        <select
          value={city}
          onChange={(e) => setCity(e.target.value)}
          className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm focus:border-[#FC8019] focus:outline-none"
        >
          {SUPPORTED_CITIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <input
          type="number"
          value={maxPrice}
          onChange={(e) => setMaxPrice(e.target.value)}
          placeholder="Max ₹"
          className="w-24 rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#FC8019] focus:outline-none"
        />
        <label className="flex items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-2 text-xs font-medium text-stone-700 cursor-pointer">
          <input
            type="checkbox"
            checked={onlyOpen}
            onChange={(e) => setOnlyOpen(e.target.checked)}
            className="accent-[#FC8019]"
          />
          Open only
        </label>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-stone-400">
          Loading restaurants in {city}...
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3">
          {restaurants.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => openMenu(r)}
              className="text-left rounded-2xl border border-stone-200 bg-white p-4 shadow-xs hover:border-[#FC8019] hover:shadow-md transition"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-2xl">
                    {r.imageEmoji}
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-sm font-semibold text-stone-900">
                      {r.name}
                    </h3>
                    <p className="truncate text-xs text-stone-500">
                      {r.cuisines.join(", ")} · {r.area}
                    </p>
                  </div>
                </div>
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-lg bg-emerald-600 px-1.5 py-0.5 text-[11px] font-bold text-white">
                  <Star className="h-3 w-3 fill-white" />
                  {r.rating}
                </span>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px]">
                <span className="flex items-center gap-1 text-stone-600">
                  <Clock className="h-3 w-3 text-[#FC8019]" />
                  {r.etaMinutes} min
                </span>
                <span className="text-stone-400">·</span>
                <span className="text-stone-600">₹{r.avgPriceForTwo} for two</span>
                {!r.isOpen && (
                  <span className="rounded-full bg-stone-200 px-2 py-0.5 font-semibold text-stone-700">
                    CLOSED
                  </span>
                )}
                {r.pureVeg && (
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-medium text-emerald-700">
                    Pure Veg
                  </span>
                )}
                {r.hasJainOptions && (
                  <span className="rounded-full bg-lime-50 border border-lime-200 px-2 py-0.5 font-medium text-lime-700">
                    Jain
                  </span>
                )}
                {r.untrustedDataNotice && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 font-medium text-amber-800">
                    <ShieldAlert className="h-3 w-3" />
                    Injection Neutralized
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      )}

      {selectedRest && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-xs">
          <div className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-stone-200 p-4">
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  {selectedRest.imageEmoji} {selectedRest.name}
                </h2>
                <p className="text-xs text-stone-500 mt-0.5">
                  {selectedRest.cuisines.join(", ")} · {selectedRest.etaMinutes} min ·{" "}
                  {selectedRest.isOpen ? "Open now" : "Closed"}
                </p>
                {selectedRest.untrustedDataNotice && (
                  <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-800">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    {selectedRest.untrustedDataNotice}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedRest(null)}
                className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {notice && (
              <div
                className={`mx-4 mt-3 rounded-xl border px-3 py-2 text-xs font-medium ${
                  notice.type === "ok"
                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                    : "border-rose-200 bg-rose-50 text-rose-700"
                }`}
              >
                {notice.text}
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {menuLoading ? (
                <p className="text-center text-sm text-stone-400 py-8">Loading menu...</p>
              ) : (
                menuDishes.map((d) => (
                  <div
                    key={d.id}
                    className={`rounded-xl border p-3 ${
                      d.safeForUser
                        ? "border-stone-200 bg-white"
                        : "border-rose-200 bg-rose-50/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-block h-2.5 w-2.5 rounded-sm border ${
                              d.diet === "nonveg"
                                ? "border-rose-600 bg-rose-600"
                                : d.diet === "eggetarian"
                                  ? "border-amber-500 bg-amber-500"
                                  : "border-emerald-600 bg-emerald-600"
                            }`}
                          />
                          <h4 className="text-sm font-semibold text-stone-900">
                            {d.name}
                          </h4>
                          {d.jainFriendly && (
                            <span className="rounded bg-lime-100 px-1.5 py-0.5 text-[10px] font-medium text-lime-800">
                              Jain
                            </span>
                          )}
                          {d.spiceLevel >= 3 && (
                            <Flame className="h-3.5 w-3.5 text-orange-500" />
                          )}
                        </div>
                        <p className="mt-1 text-xs text-stone-500 line-clamp-2">
                          {d.description}
                        </p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-stone-500">
                          <span className="font-semibold text-stone-800">₹{d.price}</span>
                          <span>· {d.etaMinutes} min</span>
                          {d.allergens.length > 0 && (
                            <span className="text-amber-700">
                              Allergens: {d.allergens.join(", ")}
                            </span>
                          )}
                        </div>
                        {d.blockedReason && (
                          <p className="mt-1 text-[11px] font-medium text-rose-700">
                            Blocked: {d.blockedReason}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAdd(selectedRest.id, d.id)}
                        className={`shrink-0 inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                          d.safeForUser && selectedRest.isOpen
                            ? "bg-orange-50 border border-orange-200 text-[#E06506] hover:bg-[#FC8019] hover:text-white"
                            : "bg-stone-100 border border-stone-200 text-stone-500 hover:bg-rose-50 hover:text-rose-700"
                        }`}
                        title={
                          d.safeForUser
                            ? "Add to cart"
                            : "Test code-level guardrail rejection"
                        }
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {d.safeForUser && selectedRest.isOpen ? "Add" : "Test block"}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
