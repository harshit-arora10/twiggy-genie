"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, FastForward, Radio, XCircle } from "lucide-react";
import type { OrderView } from "@/lib/client-types";
import type { OrderStatus } from "@/lib/types";

const STAGES: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

const STAGE_LABEL: Record<OrderStatus, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

interface Props {
  initialOrder: OrderView;
  enableSse?: boolean;
  onOrderChange?: (order: OrderView) => void;
}

export function OrderTrackerCard({
  initialOrder,
  enableSse = true,
  onOrderChange,
}: Props) {
  const [order, setOrder] = useState<OrderView>(initialOrder);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sseActive, setSseActive] = useState(false);

  useEffect(() => {
    setOrder(initialOrder);
  }, [initialOrder]);

  useEffect(() => {
    if (
      !enableSse ||
      order.status === "DELIVERED" ||
      order.status === "CANCELLED"
    ) {
      setSseActive(false);
      return;
    }

    const es = new EventSource(`/api/orders/${order.id}/stream`);
    setSseActive(true);

    const onStatus = (ev: MessageEvent) => {
      try {
        const next: OrderView = JSON.parse(ev.data);
        setOrder(next);
        onOrderChange?.(next);
      } catch {
        // ignore parse issues
      }
    };

    es.addEventListener("status", onStatus as EventListener);
    es.addEventListener("done", (ev) => {
      onStatus(ev as MessageEvent);
      setSseActive(false);
      es.close();
    });
    es.onerror = () => {
      setSseActive(false);
      es.close();
    };

    return () => {
      es.close();
      setSseActive(false);
    };
  }, [order.id, order.status, enableSse, onOrderChange]);

  const handleAdvance = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/advance`, {
        method: "POST",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Failed to advance");
      setOrder(data.order);
      onOrderChange?.(data.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${order.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled from Twiggy Genie" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error?.message || "Cannot cancel");
      setOrder(data.order);
      onOrderChange?.(data.order);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed");
    } finally {
      setBusy(false);
    }
  };

  const stageIdx = STAGES.indexOf(order.status);
  const canCancel = order.status === "PLACED" || order.status === "ACCEPTED";
  const canAdvance =
    order.status !== "DELIVERED" && order.status !== "CANCELLED";

  return (
    <div className="rounded-2xl border border-orange-200 bg-white p-4 shadow-xs">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="font-semibold text-stone-900 text-sm">
              {order.restaurantName}
            </span>
            <span className="rounded-full bg-stone-100 px-2 py-0.5 font-mono text-[10px] text-stone-500">
              {order.id}
            </span>
          </div>
          <p className="text-xs text-stone-500 mt-0.5">
            ₹{order.total.toFixed(0)} · {order.items.reduce((s, i) => s + i.quantity, 0)} item(s) · ETA ~{order.etaMinutes} min
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          {sseActive && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[10px] font-medium text-emerald-700">
              <Radio className="h-3 w-3 animate-pulse" />
              Live SSE
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              order.status === "CANCELLED"
                ? "bg-rose-100 text-rose-700"
                : order.status === "DELIVERED"
                  ? "bg-emerald-100 text-emerald-700"
                  : "bg-orange-100 text-[#E06506]"
            }`}
          >
            {order.status === "CANCELLED" ? (
              <XCircle className="h-3.5 w-3.5" />
            ) : order.status === "DELIVERED" ? (
              <CheckCircle2 className="h-3.5 w-3.5" />
            ) : (
              <Clock className="h-3.5 w-3.5" />
            )}
            {STAGE_LABEL[order.status]}
          </span>
        </div>
      </div>

      {order.status !== "CANCELLED" && (
        <div className="grid grid-cols-5 gap-1.5 mb-3">
          {STAGES.map((st, idx) => {
            const done = idx <= stageIdx;
            return (
              <div key={st} className="text-center">
                <div
                  className={`h-1.5 rounded-full mb-1 transition-all ${
                    done ? "bg-[#FC8019]" : "bg-stone-200"
                  }`}
                />
                <span
                  className={`text-[10px] font-medium ${
                    done ? "text-stone-800" : "text-stone-400"
                  }`}
                >
                  {STAGE_LABEL[st]}
                </span>
              </div>
            );
          })}
        </div>
      )}

      <div className="text-xs text-stone-600 mb-3">
        {order.items.map((i) => `${i.quantity}× ${i.name}`).join(" · ")}
      </div>

      {error && (
        <p className="text-xs text-rose-600 mb-2">{error}</p>
      )}

      <div className="flex flex-wrap gap-2">
        {canAdvance && (
          <button
            type="button"
            disabled={busy}
            onClick={handleAdvance}
            className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-stone-800 disabled:opacity-50"
          >
            <FastForward className="h-3 w-3" />
            Advance Status
          </button>
        )}
        {canCancel && (
          <button
            type="button"
            disabled={busy}
            onClick={handleCancel}
            className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-medium text-rose-700 hover:bg-rose-100 disabled:opacity-50"
          >
            Cancel Order
          </button>
        )}
      </div>
    </div>
  );
}
