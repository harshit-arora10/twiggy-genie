"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Clock,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Users,
} from "lucide-react";
import type {
  CartSummaryView,
  OrderPreviewView,
  OrderView,
  PublicUser,
} from "@/lib/client-types";

interface Props {
  user: PublicUser | null;
  cart: CartSummaryView | null;
  onCartChange: (cart: CartSummaryView) => void;
  onOrderPlaced: (order: OrderView) => void;
}

export function CartPanel({ user, cart, onCartChange, onOrderPlaced }: Props) {
  const [preview, setPreview] = useState<OrderPreviewView | null>(null);
  const [highValueAck, setHighValueAck] = useState(false);
  const [groupLink, setGroupLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateQty = async (dishId: string, quantity: number) => {
    setBusy(true);
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    try {
      const res = await fetch("/api/cart", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, quantity }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Update failed");
      onCartChange(data.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const clearCart = async () => {
    setBusy(true);
    setError(null);
    setPreview(null);
    setHighValueAck(false);
    try {
      const res = await fetch("/api/cart", { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Clear failed");
      onCartChange(data.cart);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const handlePreview = async () => {
    setBusy(true);
    setError(null);
    setHighValueAck(false);
    try {
      const res = await fetch("/api/orders/preview", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Preview failed");
      setPreview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Preview failed");
    } finally {
      setBusy(false);
    }
  };

  const handlePlaceOrder = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmationId: preview.confirmationId,
          confirmHighValue: preview.summary.requiresHighValueConfirmation
            ? highValueAck
            : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Order failed");
      setPreview(null);
      setHighValueAck(false);
      onOrderPlaced(data.order);
      // Refresh empty cart
      const cartRes = await fetch("/api/cart");
      if (cartRes.ok) {
        const cartData = await cartRes.json();
        onCartChange(cartData.cart);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Order failed");
    } finally {
      setBusy(false);
    }
  };

  const handleGroupOrder = async () => {
    if (!cart?.restaurantId) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/group", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: cart.restaurantId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Group order failed");
      const fullUrl = `${window.location.origin}${data.sharePath}`;
      setGroupLink(fullUrl);
      navigator.clipboard?.writeText(fullUrl).catch(() => {});
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create group link");
    } finally {
      setBusy(false);
    }
  };

  return (
    <aside className="flex h-full flex-col rounded-2xl border border-stone-200 bg-white shadow-xs overflow-hidden">
      <div className="flex items-center justify-between border-b border-stone-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <ShoppingBag className="h-4 w-4 text-[#FC8019]" />
          <h3 className="text-sm font-semibold text-stone-900">Live Cart</h3>
          {cart && cart.itemCount > 0 && (
            <span className="rounded-full bg-[#FC8019] px-1.5 py-0.5 text-[10px] font-bold text-white">
              {cart.itemCount}
            </span>
          )}
        </div>
        {cart && cart.items.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            disabled={busy}
            className="text-xs text-stone-400 hover:text-rose-600 transition"
            title="Clear cart"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {!cart || cart.items.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center py-10">
            <div className="mb-3 rounded-2xl bg-orange-50 p-4 text-3xl">🛒</div>
            <p className="text-sm font-medium text-stone-700">Your cart is empty</p>
            <p className="mt-1 text-xs text-stone-400 max-w-[200px]">
              Ask Genie to find something tasty or add dishes from the Restaurants tab.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl bg-orange-50/70 border border-orange-100 p-2.5">
              <p className="text-xs font-semibold text-stone-900 truncate">
                {cart.restaurantName}
              </p>
              <p className="mt-0.5 flex items-center gap-1 text-[11px] text-stone-500">
                <Clock className="h-3 w-3 text-[#FC8019]" />
                ETA ~{cart.etaMinutes} mins ({cart.distanceKm} km)
              </p>
            </div>

            <div className="flex flex-wrap gap-1">
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
                <ShieldCheck className="h-3 w-3" />
                {user?.diet.toUpperCase()} verified
              </span>
              {user && user.allergens.length > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200">
                  No {user.allergens.join(", ")}
                </span>
              )}
            </div>

            <div className="divide-y divide-stone-100">
              {cart.items.map((item) => (
                <div key={item.dishId} className="flex items-start justify-between gap-2 py-2.5">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium text-stone-800 leading-snug">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      ₹{item.price} each {item.spiceLevel >= 3 ? "· 🌶️" : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 rounded-lg border border-stone-200 bg-stone-50 p-0.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => updateQty(item.dishId, item.quantity - 1)}
                      className="rounded p-1 text-stone-600 hover:bg-white"
                      aria-label="Decrease"
                    >
                      <Minus className="h-3 w-3" />
                    </button>
                    <span className="w-5 text-center text-xs font-semibold">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => updateQty(item.dishId, item.quantity + 1)}
                      className="rounded p-1 text-[#FC8019] hover:bg-white"
                      aria-label="Increase"
                    >
                      <Plus className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {cart.warnings.map((w, i) => (
              <div
                key={i}
                className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[11px] text-amber-800"
              >
                <AlertTriangle className="h-3.5 w-3.5 mt-0.5 shrink-0" />
                <span>{w}</span>
              </div>
            ))}

            {groupLink && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-2.5 text-[11px] text-indigo-800">
                <p className="font-semibold mb-1">Group link copied!</p>
                <a
                  href={groupLink}
                  target="_blank"
                  rel="noreferrer"
                  className="underline break-all"
                >
                  {groupLink}
                </a>
              </div>
            )}

            <button
              type="button"
              onClick={handleGroupOrder}
              disabled={busy}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-stone-200 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
            >
              <Users className="h-3.5 w-3.5" />
              Share Group Order Link
            </button>
          </div>
        )}
      </div>

      {cart && cart.items.length > 0 && (
        <div className="border-t border-stone-100 bg-stone-50/70 p-4 space-y-2.5">
          <div className="space-y-1 text-xs">
            <div className="flex justify-between text-stone-500">
              <span>Subtotal</span>
              <span>₹{cart.subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-stone-500">
              <span>Delivery fee</span>
              <span>
                {cart.deliveryFee === 0 ? (
                  <span className="text-emerald-600 font-medium">FREE</span>
                ) : (
                  `₹${cart.deliveryFee.toFixed(2)}`
                )}
              </span>
            </div>
            <div className="flex justify-between text-stone-500">
              <span>GST (5%)</span>
              <span>₹{cart.taxes.toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-stone-200 pt-1.5 text-sm font-bold text-stone-900">
              <span>Grand Total</span>
              <span>₹{cart.total.toFixed(2)}</span>
            </div>
          </div>

          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 p-2 text-[11px] text-rose-700">
              {error}
            </div>
          )}

          {!preview ? (
            <button
              type="button"
              disabled={busy}
              onClick={handlePreview}
              className="w-full rounded-xl bg-[#FC8019] py-2.5 text-xs font-semibold text-white hover:bg-[#E06506] transition disabled:opacity-50"
            >
              Preview Order & Get Confirmation ID
            </button>
          ) : (
            <div className="space-y-2 rounded-xl border border-emerald-200 bg-emerald-50/70 p-2.5">
              <div className="text-[11px] text-emerald-900">
                <p className="font-semibold">Ready to confirm</p>
                <p className="font-mono text-[10px] text-emerald-700 mt-0.5">
                  ID: {preview.confirmationId}
                </p>
              </div>
              {preview.summary.requiresHighValueConfirmation && (
                <label className="flex items-start gap-2 text-[11px] font-medium text-amber-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={highValueAck}
                    onChange={(e) => setHighValueAck(e.target.checked)}
                    className="mt-0.5 accent-[#FC8019]"
                  />
                  <span>
                    I confirm this high-value order of ₹
                    {preview.summary.total.toFixed(2)} (above ₹2,000).
                  </span>
                </label>
              )}
              <button
                type="button"
                disabled={
                  busy ||
                  (preview.summary.requiresHighValueConfirmation && !highValueAck)
                }
                onClick={handlePlaceOrder}
                className="w-full rounded-xl bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700 transition disabled:opacity-50"
              >
                Confirm & Place Order (₹{preview.summary.total.toFixed(0)})
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
