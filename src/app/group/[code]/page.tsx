"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Plus, Users } from "lucide-react";
import type { MenuDishView } from "@/lib/client-types";

interface GroupState {
  _id: string;
  hostName: string;
  restaurantName: string;
  city: string;
  items: Array<{
    dishId: string;
    name: string;
    price: number;
    quantity: number;
    addedBy: string;
  }>;
  status: string;
}

export default function GroupOrderPage() {
  const params = useParams<{ code: string }>();
  const code = params.code;
  const [group, setGroup] = useState<GroupState | null>(null);
  const [menu, setMenu] = useState<MenuDishView[]>([]);
  const [friendName, setFriendName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/group/${code}`);
    const data = await res.json();
    if (!res.ok) {
      setError(data.error?.message || "Group order not found.");
      return;
    }
    setGroup(data.group);
    setMenu(data.menu ?? []);
  }, [code]);

  useEffect(() => {
    load();
  }, [load]);

  const addItem = async (dishId: string) => {
    if (!friendName.trim()) {
      setError("Enter your name first so the host knows who added what!");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await fetch(`/api/group/${code}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dishId, quantity: 1, addedBy: friendName.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Could not add item");
      setGroup(data.group);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error");
    } finally {
      setBusy(false);
    }
  };

  const subtotal = (group?.items ?? []).reduce(
    (s, i) => s + i.price * i.quantity,
    0
  );

  return (
    <div className="mx-auto max-w-4xl p-6 space-y-6">
      <div className="rounded-2xl border border-orange-200 bg-white p-5 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-[#E06506]">
            <Users className="h-3.5 w-3.5" />
            Group Order · {code}
          </div>
          <h1 className="text-xl font-bold text-stone-900 mt-1">
            {group?.restaurantName ?? "Loading group order..."}
          </h1>
          {group && (
            <p className="text-xs text-stone-500">
              Hosted by {group.hostName} in {group.city} · {group.items.length} item(s) · ₹{subtotal}
            </p>
          )}
        </div>
        <input
          value={friendName}
          onChange={(e) => setFriendName(e.target.value)}
          placeholder="Your name (e.g. Riya)"
          className="rounded-xl border border-stone-200 px-3 py-2 text-sm focus:border-[#FC8019] focus:outline-none"
        />
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-700">
          {error}
        </div>
      )}

      {group && (
        <div className="grid md:grid-cols-[1fr_280px] gap-4">
          <div className="space-y-2.5">
            <h2 className="text-sm font-semibold text-stone-800">Add your dishes</h2>
            {menu.slice(0, 15).map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between rounded-xl border border-stone-200 bg-white p-3"
              >
                <div>
                  <p className="text-sm font-semibold text-stone-900">{d.name}</p>
                  <p className="text-xs text-stone-500">
                    ₹{d.price} · {d.diet.toUpperCase()}
                    {d.allergens.length ? ` · ${d.allergens.join(", ")}` : ""}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => addItem(d.id)}
                  className="inline-flex items-center gap-1 rounded-xl bg-[#FC8019] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#E06506] disabled:opacity-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-stone-200 bg-white p-4 h-fit sticky top-4">
            <h3 className="text-sm font-semibold text-stone-900 mb-3">
              Shared Cart
            </h3>
            {group.items.length === 0 ? (
              <p className="text-xs text-stone-400">No items added yet.</p>
            ) : (
              <div className="space-y-2 text-xs">
                {group.items.map((i, idx) => (
                  <div key={`${i.dishId}-${idx}`} className="flex justify-between">
                    <div>
                      <p className="font-medium text-stone-800">
                        {i.quantity}× {i.name}
                      </p>
                      <p className="text-[10px] text-stone-400">by {i.addedBy}</p>
                    </div>
                    <span className="font-semibold">₹{i.price * i.quantity}</span>
                  </div>
                ))}
                <div className="border-t border-stone-200 pt-2 flex justify-between font-bold text-sm">
                  <span>Subtotal</span>
                  <span>₹{subtotal}</span>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
