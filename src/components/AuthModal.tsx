"use client";

import React, { useState } from "react";
import { ShieldCheck, X } from "lucide-react";
import type { PublicUser } from "@/lib/client-types";
import { ALLERGEN_LIST, SUPPORTED_CITIES, type DietType } from "@/lib/types";

interface AuthModalProps {
  mode: "auth" | "profile";
  currentUser: PublicUser | null;
  onClose: () => void;
  onSuccess: (user: PublicUser) => void;
  onLogout?: () => void;
}

const DIET_LABELS: Record<DietType, string> = {
  jain: "Jain",
  veg: "Pure Veg",
  eggetarian: "Eggetarian",
  nonveg: "Non-Veg",
};

export function AuthModal({
  mode,
  currentUser,
  onClose,
  onSuccess,
  onLogout,
}: AuthModalProps) {
  const [tab, setTab] = useState<"login" | "signup">(
    mode === "auth" ? "signup" : "login"
  );
  const [email, setEmail] = useState(currentUser?.email ?? "");
  const [password, setPassword] = useState("");
  const [name, setName] = useState(currentUser?.name ?? "");
  const [address, setAddress] = useState(
    currentUser?.address ?? "12th Main, Indiranagar"
  );
  const [city, setCity] = useState(currentUser?.city ?? "Bengaluru");
  const [diet, setDiet] = useState<DietType>(currentUser?.diet ?? "veg");
  const [allergens, setAllergens] = useState<string[]>(
    currentUser?.allergens ?? ["peanuts"]
  );
  const [budget, setBudget] = useState(String(currentUser?.budget ?? 500));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleAllergen = (a: string) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      if (mode === "profile") {
        const res = await fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name,
            address,
            city,
            diet,
            allergens,
            budget: Number(budget) || 500,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error?.message || "Update failed");
        onSuccess(data.user);
        return;
      }

      const url = tab === "login" ? "/api/auth/login" : "/api/auth/signup";
      const payload =
        tab === "login"
          ? { email, password }
          : {
              email,
              password,
              name: name || "Foodie",
              address,
              city,
              diet,
              allergens,
              budget: Number(budget) || 500,
            };
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Authentication failed");
      onSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemo = async () => {
    setLoading(true);
    setError(null);
    try {
      const rand = Math.floor(Math.random() * 100000);
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: `demo_${rand}@twiggy.local`,
          password: `demo-${rand}-pass`,
          name: "Demo Foodie",
          address: "100 Feet Road, Indiranagar",
          city: "Bengaluru",
          diet: "veg",
          allergens: ["peanuts"],
          budget: 500,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Demo signup failed");
      onSuccess(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create demo account");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-stone-200 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#FC8019] text-white font-bold">
              T
            </span>
            <div>
              <h2 className="text-lg font-semibold text-stone-900">
                {mode === "profile" ? "Dietary Profile & Guardrails" : "Welcome to Twiggy Genie"}
              </h2>
              <p className="text-xs text-stone-500">
                {mode === "profile"
                  ? "Enforced in code across chat & MCP tools"
                  : "Sign in or create an isolated account"}
              </p>
            </div>
          </div>
          {currentUser && (
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
              aria-label="Close"
            >
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        {mode === "auth" && (
          <>
            <button
              type="button"
              onClick={handleQuickDemo}
              disabled={loading}
              className="mb-4 flex w-full items-center justify-center gap-2 rounded-xl border border-orange-200 bg-orange-50 px-4 py-2.5 text-sm font-medium text-[#E06506] hover:bg-orange-100 transition disabled:opacity-50"
            >
              <ShieldCheck className="h-4 w-4" />
              One-Click Demo Account (Veg · No Peanuts · ₹500)
            </button>
            <div className="grid grid-cols-2 rounded-xl bg-stone-100 p-1 mb-4 text-sm font-medium">
              <button
                type="button"
                onClick={() => setTab("signup")}
                className={`rounded-lg py-1.5 transition ${
                  tab === "signup"
                    ? "bg-white text-stone-900 shadow-xs"
                    : "text-stone-500"
                }`}
              >
                Sign Up
              </button>
              <button
                type="button"
                onClick={() => setTab("login")}
                className={`rounded-lg py-1.5 transition ${
                  tab === "login"
                    ? "bg-white text-stone-900 shadow-xs"
                    : "text-stone-500"
                }`}
              >
                Log In
              </button>
            </div>
          </>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-sm">
          {mode === "auth" && (
            <>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Email
                </label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 focus:border-[#FC8019] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1">
                  Password
                </label>
                <input
                  required
                  minLength={6}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className="w-full rounded-xl border border-stone-200 px-3 py-2 focus:border-[#FC8019] focus:outline-none"
                />
              </div>
            </>
          )}

          {(mode === "profile" || tab === "signup") && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Name
                  </label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Harshit"
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 focus:border-[#FC8019] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    City
                  </label>
                  <select
                    value={city}
                    onChange={(e) => setCity(e.target.value as typeof city)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 bg-white focus:border-[#FC8019] focus:outline-none"
                  >
                    {SUPPORTED_CITIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Delivery Address
                  </label>
                  <input
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 focus:border-[#FC8019] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">
                    Budget (₹)
                  </label>
                  <input
                    type="number"
                    min={100}
                    max={20000}
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full rounded-xl border border-stone-200 px-3 py-2 focus:border-[#FC8019] focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1.5">
                  Diet (strictly enforced in code)
                </label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(["jain", "veg", "eggetarian", "nonveg"] as DietType[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setDiet(d)}
                      className={`rounded-xl border px-2 py-2 text-xs font-medium transition ${
                        diet === d
                          ? d === "nonveg"
                            ? "border-rose-500 bg-rose-50 text-rose-700"
                            : "border-emerald-600 bg-emerald-50 text-emerald-700"
                          : "border-stone-200 text-stone-600 hover:bg-stone-50"
                      }`}
                    >
                      {DIET_LABELS[d]}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-stone-600 mb-1.5">
                  Allergens to strictly block
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALLERGEN_LIST.map((a) => {
                    const active = allergens.includes(a);
                    return (
                      <button
                        key={a}
                        type="button"
                        onClick={() => toggleAllergen(a)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                          active
                            ? "border-rose-400 bg-rose-50 text-rose-700"
                            : "border-stone-200 text-stone-500 hover:bg-stone-50"
                        }`}
                      >
                        {active ? "✕ " : ""}
                        {a.replace("_", " ")}
                      </button>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {error}
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            {mode === "profile" && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                className="rounded-xl border border-stone-200 px-4 py-2.5 text-xs font-medium text-stone-600 hover:bg-stone-50"
              >
                Log out
              </button>
            )}
            <button
              type="submit"
              disabled={loading}
              className="flex-1 rounded-xl bg-[#FC8019] px-4 py-2.5 font-semibold text-white hover:bg-[#E06506] transition disabled:opacity-50"
            >
              {loading
                ? "Please wait..."
                : mode === "profile"
                  ? "Save Profile"
                  : tab === "login"
                    ? "Log In"
                    : "Create Account"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
