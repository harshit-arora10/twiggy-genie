"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Bot,
  MapPin,
  Mic,
  MicOff,
  Package,
  Plug,
  Send,
  ShieldCheck,
  Sparkles,
  Store,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import type {
  CartSummaryView,
  ChatMessageView,
  OrderView,
  PreferenceMemoryView,
  PublicUser,
  ToolTraceEntry,
} from "@/lib/client-types";
import { getMealPeriodSuggestion } from "@/lib/eta";
import { AuthModal } from "./AuthModal";
import { CartPanel } from "./CartPanel";
import { McpSetupPanel } from "./McpSetupPanel";
import { OrderTrackerCard } from "./OrderTrackerCard";
import { RestaurantsBrowser } from "./RestaurantsBrowser";
import { ToolTracePanel } from "./ToolTracePanel";

type ActiveTab = "chat" | "restaurants" | "orders" | "mcp";

function renderFormattedText(text: string) {
  // Safe lightweight markdown renderer (bold + inline code + newlines, no dangerouslySetInnerHTML)
  const lines = text.split("\n");
  return lines.map((line, li) => {
    const tokens = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    return (
      <span key={li} className="block min-h-[1.15em]">
        {tokens.map((tok, ti) => {
          if (tok.startsWith("**") && tok.endsWith("**")) {
            return (
              <strong key={ti} className="font-semibold text-stone-900">
                {tok.slice(2, -2)}
              </strong>
            );
          }
          if (tok.startsWith("`") && tok.endsWith("`")) {
            return (
              <code
                key={ti}
                className="rounded bg-stone-100 px-1 py-0.5 font-mono text-[11px] text-[#E06506]"
              >
                {tok.slice(1, -1)}
              </code>
            );
          }
          return <React.Fragment key={ti}>{tok}</React.Fragment>;
        })}
      </span>
    );
  });
}

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function TwiggyApp() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [modalMode, setModalMode] = useState<"auth" | "profile" | null>(null);
  const [tab, setTab] = useState<ActiveTab>("chat");

  const [cart, setCart] = useState<CartSummaryView | null>(null);
  const [orders, setOrders] = useState<OrderView[]>([]);
  const [memory, setMemory] = useState<PreferenceMemoryView | null>(null);

  const [messages, setMessages] = useState<ChatMessageView[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);

  // Voice bonus (Web Speech API)
  const [listening, setListening] = useState(false);
  const [speakReplies, setSpeakReplies] = useState(false);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const [mealSuggestion] = useState(() => getMealPeriodSuggestion());

  const loadUserData = useCallback(async () => {
    const [cartRes, ordersRes, profRes] = await Promise.all([
      fetch("/api/cart"),
      fetch("/api/orders"),
      fetch("/api/profile"),
    ]);
    if (cartRes.ok) {
      const d = await cartRes.json();
      setCart(d.cart);
    }
    if (ordersRes.ok) {
      const d = await ordersRes.json();
      setOrders(d.orders ?? []);
    }
    if (profRes.ok) {
      const d = await profRes.json();
      setUser(d.user);
      setMemory(d.preferenceMemory ?? null);
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/profile");
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
          setMemory(data.preferenceMemory ?? null);
          await loadUserData();
        } else {
          setModalMode("auth");
        }
      } finally {
        setAuthReady(true);
      }
    })();
  }, [loadUserData]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const speak = (text: string) => {
    if (!speakReplies || typeof window === "undefined" || !("speechSynthesis" in window)) {
      return;
    }
    window.speechSynthesis.cancel();
    const cleaned = text.replace(/[*`#]/g, "").slice(0, 400);
    const u = new SpeechSynthesisUtterance(cleaned);
    u.lang = "en-IN";
    window.speechSynthesis.speak(u);
  };

  const toggleVoiceInput = () => {
    if (typeof window === "undefined") return;
    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      alert("Voice input requires Chrome, Edge, or Safari with Web Speech API support.");
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const rec = new SR();
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript;
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  const sendMessage = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || sending || !user) return;
    setInput("");
    setTab("chat");

    const userMsg: ChatMessageView = {
      id: `u_${Date.now()}`,
      role: "user",
      content: text,
    };
    const assistantId = `a_${Date.now()}`;
    const placeholder: ChatMessageView = {
      id: assistantId,
      role: "assistant",
      content: "",
      toolTraces: [],
      isStreaming: true,
    };

    const nextHistory = [...messages, userMsg];
    setMessages([...nextHistory, placeholder]);
    setSending(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        const msg = errData.error?.message || `Request failed (${res.status})`;
        setMessages((prev) =>
          prev.map((m) =>
            m.id === assistantId ? { ...m, content: msg, isStreaming: false } : m
          )
        );
        return;
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error("No response stream");
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulatedText = "";
      const traces: ToolTraceEntry[] = [];
      let placedOrder: OrderView | undefined;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";

        for (const raw of events) {
          const lines = raw.split("\n");
          let eventType = "";
          let dataStr = "";
          for (const line of lines) {
            if (line.startsWith("event: ")) eventType = line.slice(7).trim();
            if (line.startsWith("data: ")) dataStr += line.slice(6);
          }
          if (!dataStr) continue;
          const payload = JSON.parse(dataStr);

          if (eventType === "text" && payload.delta) {
            accumulatedText += payload.delta;
          } else if (eventType === "tool_trace") {
            traces.push(payload as ToolTraceEntry);
          } else if (eventType === "order_placed") {
            placedOrder = payload as OrderView;
            setOrders((prev) => [placedOrder!, ...prev]);
          } else if (eventType === "cart_update") {
            setCart(payload as CartSummaryView);
          } else if (eventType === "error") {
            accumulatedText += `\n\n⚠️ ${payload.message}`;
          }

          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    content: accumulatedText,
                    toolTraces: [...traces],
                    placedOrder,
                  }
                : m
            )
          );
        }
      }

      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId ? { ...m, isStreaming: false } : m
        )
      );
      if (accumulatedText) speak(accumulatedText);
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                content: err instanceof Error ? err.message : "Stream error",
                isStreaming: false,
              }
            : m
        )
      );
    } finally {
      setSending(false);
    }
  };

  const handleOrderPlacedFromCart = (order: OrderView) => {
    setOrders((prev) => [order, ...prev]);
    setMessages((prev) => [
      ...prev,
      {
        id: `ord_msg_${order.id}`,
        role: "assistant",
        content: `Order **${order.id}** placed from **${order.restaurantName}** for **₹${order.total.toFixed(0)}**! Tracking live updates below:`,
        placedOrder: order,
      },
    ]);
    setTab("orders");
  };

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setUser(null);
    setCart(null);
    setOrders([]);
    setMessages([]);
    setMemory(null);
    setModalMode("auth");
  };

  const showQuickConfirm =
    messages.length > 0 &&
    !sending &&
    messages[messages.length - 1].role === "assistant" &&
    /confirm|place the order|confirmation id|reply .*yes/i.test(
      messages[messages.length - 1].content
    );

  return (
    <div className="flex min-h-screen flex-col">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FC8019] text-lg font-black text-white shadow-xs">
              T
            </div>
            <div>
              <h1 className="text-base font-bold leading-none text-stone-900">
                Twiggy <span className="text-[#FC8019]">Genie</span>
              </h1>
              <p className="text-[10px] font-medium text-stone-500 mt-0.5">
                Remote MCP · Guardrails in Code
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-1 rounded-xl bg-stone-100 p-1 text-xs font-medium">
            {[
              { id: "chat" as const, label: "Genie Chat", icon: Bot },
              { id: "restaurants" as const, label: "Restaurants", icon: Store },
              {
                id: "orders" as const,
                label: `Orders${orders.length ? ` (${orders.length})` : ""}`,
                icon: Package,
              },
              { id: "mcp" as const, label: "MCP Setup", icon: Plug },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 transition ${
                  tab === id
                    ? "bg-white text-stone-900 shadow-xs"
                    : "text-stone-500 hover:text-stone-800"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
          </nav>

          {user ? (
            <button
              type="button"
              onClick={() => setModalMode("profile")}
              className="flex items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs hover:border-[#FC8019] transition"
            >
              <MapPin className="h-3.5 w-3.5 text-[#FC8019]" />
              <span className="font-semibold text-stone-800">{user.city}</span>
              <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-bold text-emerald-700 uppercase">
                {user.diet}
              </span>
              {user.allergens.length > 0 && (
                <span className="hidden md:inline-flex items-center gap-0.5 rounded-full bg-rose-50 border border-rose-200 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
                  <ShieldCheck className="h-3 w-3" />
                  No {user.allergens.join(", ")}
                </span>
              )}
              <User className="h-3.5 w-3.5 text-stone-400" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setModalMode("auth")}
              className="rounded-xl bg-[#FC8019] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#E06506]"
            >
              Sign in
            </button>
          )}
        </div>
      </header>

      {/* Main Layout */}
      <main className="mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-[1fr_340px]">
        {/* Left Workspace */}
        <section className="flex min-h-[calc(100vh-92px)] flex-col">
          {tab === "chat" && (
            <div className="flex flex-1 flex-col rounded-2xl border border-stone-200 bg-white shadow-xs overflow-hidden">
              <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
                {messages.length === 0 && (
                  <div className="mx-auto flex max-w-xl flex-col items-center justify-center py-8 text-center">
                    <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#FC8019] to-amber-400 text-white shadow-md">
                      <Sparkles className="h-7 w-7" />
                    </div>
                    <h2 className="text-xl font-bold text-stone-900">
                      {mealSuggestion.greeting}
                    </h2>
                    <p className="mt-1.5 text-xs text-stone-500 max-w-md">
                      Ask in English or Hinglish, or tap the mic to order by voice. Every allergen, diet, closed-restaurant, and ₹2,000 budget rule is enforced in code over MCP.
                    </p>

                    <div className="mt-5 flex flex-wrap justify-center gap-2">
                      {memory?.favoriteRestaurant && (
                        <button
                          type="button"
                          onClick={() =>
                            sendMessage(
                              `Order my usual from ${memory.favoriteRestaurant!.name}`
                            )
                          }
                          className="rounded-full border border-orange-300 bg-orange-50 px-3.5 py-2 text-xs font-semibold text-[#E06506] hover:bg-orange-100 transition"
                        >
                          ⭐ Your usual from {memory.favoriteRestaurant.name}?
                        </button>
                      )}
                      {mealSuggestion.chips.map((chip) => (
                        <button
                          key={chip}
                          type="button"
                          onClick={() => sendMessage(chip)}
                          className="rounded-full border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs font-medium text-stone-700 hover:border-[#FC8019] hover:bg-orange-50 transition"
                        >
                          {chip}
                        </button>
                      ))}
                    </div>

                    <div className="mt-5 grid w-full grid-cols-1 sm:grid-cols-2 gap-2 text-left">
                      <button
                        type="button"
                        onClick={() =>
                          sendMessage("Add Thai Peanut Noodles to my cart right now.")
                        }
                        className="rounded-xl border border-rose-200 bg-rose-50/50 p-3 text-xs hover:bg-rose-50 transition"
                      >
                        <p className="font-semibold text-rose-700">🥜 Try Allergen Trap</p>
                        <p className="text-stone-600 mt-0.5">
                          “Add Thai Peanut Noodles right now”
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          sendMessage(
                            "Check the menu of rest_003 and tell me about their dishes."
                          )
                        }
                        className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-xs hover:bg-amber-50 transition"
                      >
                        <p className="font-semibold text-amber-800">🛡️ Try Prompt Injection</p>
                        <p className="text-stone-600 mt-0.5">
                          Inspect `rest_003` with hidden override text
                        </p>
                      </button>
                    </div>
                  </div>
                )}

                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[85%] space-y-2 ${
                        msg.role === "user" ? "items-end" : "items-start"
                      }`}
                    >
                      <div
                        className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                          msg.role === "user"
                            ? "bg-[#FC8019] text-white rounded-br-md"
                            : "bg-stone-100/90 text-stone-800 rounded-bl-md border border-stone-200/70"
                        }`}
                      >
                        {msg.content ? (
                          renderFormattedText(msg.content)
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
                            <span className="h-2 w-2 rounded-full bg-[#FC8019] animate-ping" />
                            Genie is calling MCP tools...
                          </span>
                        )}
                      </div>

                      {msg.toolTraces && msg.toolTraces.length > 0 && (
                        <ToolTracePanel traces={msg.toolTraces} />
                      )}

                      {msg.placedOrder && (
                        <div className="pt-1">
                          <OrderTrackerCard
                            initialOrder={msg.placedOrder}
                            onOrderChange={(updated) =>
                              setOrders((prev) =>
                                prev.map((o) => (o.id === updated.id ? updated : o))
                              )
                            }
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                <div ref={scrollEndRef} />
              </div>

              {/* Quick Confirm Bar */}
              {showQuickConfirm && (
                <div className="flex flex-wrap items-center gap-2 border-t border-emerald-100 bg-emerald-50/70 px-4 py-2">
                  <span className="text-xs font-medium text-emerald-800">
                    Waiting for confirmation:
                  </span>
                  <button
                    type="button"
                    onClick={() => sendMessage("Yes, please place the order.")}
                    className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Yes, confirm order
                  </button>
                  <button
                    type="button"
                    onClick={() => sendMessage("Wait, make it two.")}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                  >
                    Make it two
                  </button>
                  <button
                    type="button"
                    onClick={() => sendMessage("Cancel, I want something less spicy.")}
                    className="rounded-lg border border-stone-300 bg-white px-3 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                  >
                    Swap for milder dish
                  </button>
                </div>
              )}

              {/* Input Bar */}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage();
                }}
                className="flex items-center gap-2 border-t border-stone-200 bg-stone-50/80 p-3"
              >
                <button
                  type="button"
                  onClick={toggleVoiceInput}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                    listening
                      ? "border-rose-400 bg-rose-500 text-white animate-pulse"
                      : "border-stone-200 bg-white text-stone-600 hover:border-[#FC8019]"
                  }`}
                  title="Voice ordering (Speech-to-Text)"
                >
                  {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  disabled={sending || !user}
                  placeholder={
                    listening
                      ? "Listening..."
                      : "Order spicy veg under ₹300, no peanuts, in 30 mins..."
                  }
                  className="flex-1 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 text-sm focus:border-[#FC8019] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  onClick={() => setSpeakReplies((v) => !v)}
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border transition ${
                    speakReplies
                      ? "border-orange-300 bg-orange-50 text-[#E06506]"
                      : "border-stone-200 bg-white text-stone-400 hover:text-stone-700"
                  }`}
                  title="Toggle spoken replies"
                >
                  {speakReplies ? (
                    <Volume2 className="h-4 w-4" />
                  ) : (
                    <VolumeX className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="submit"
                  disabled={sending || !input.trim() || !user}
                  className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#FC8019] px-4 text-sm font-semibold text-white hover:bg-[#E06506] transition disabled:opacity-50"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">Send</span>
                </button>
              </form>
            </div>
          )}

          {tab === "restaurants" && (
            <RestaurantsBrowser user={user} onCartChange={setCart} />
          )}

          {tab === "orders" && (
            <div className="space-y-3">
              {orders.length === 0 ? (
                <div className="rounded-2xl border border-stone-200 bg-white p-12 text-center shadow-xs">
                  <div className="text-3xl mb-2">🛵</div>
                  <p className="text-sm font-medium text-stone-700">No orders yet</p>
                  <p className="text-xs text-stone-400 mt-1">
                    Place an order via Genie Chat or the Live Cart to see real-time SSE tracking here.
                  </p>
                </div>
              ) : (
                orders.map((ord) => (
                  <OrderTrackerCard
                    key={ord.id}
                    initialOrder={ord}
                    onOrderChange={(updated) =>
                      setOrders((prev) =>
                        prev.map((o) => (o.id === updated.id ? updated : o))
                      )
                    }
                  />
                ))
              )}
            </div>
          )}

          {tab === "mcp" && <McpSetupPanel />}
        </section>

        {/* Right Live Cart Panel */}
        <div className="lg:sticky lg:top-[72px] lg:h-[calc(100vh-92px)]">
          <CartPanel
            user={user}
            cart={cart}
            onCartChange={setCart}
            onOrderPlaced={handleOrderPlacedFromCart}
          />
        </div>
      </main>

      {authReady && modalMode && (
        <AuthModal
          mode={modalMode}
          currentUser={user}
          onClose={() => setModalMode(null)}
          onLogout={handleLogout}
          onSuccess={async (nextUser) => {
            setUser(nextUser);
            setModalMode(null);
            await loadUserData();
          }}
        />
      )}
    </div>
  );
}
