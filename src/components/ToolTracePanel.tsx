"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ShieldAlert,
  Wrench,
} from "lucide-react";
import type { ToolTraceEntry } from "@/lib/client-types";

export function ToolTracePanel({ traces }: { traces: ToolTraceEntry[] }) {
  const [open, setOpen] = useState(false);
  if (!traces || traces.length === 0) return null;

  const blockedCount = traces.filter((t) => !t.ok).length;

  return (
    <div className="mt-2 rounded-xl border border-stone-200 bg-stone-50/90 text-xs">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-stone-600 hover:text-stone-900"
      >
        <span className="flex items-center gap-1.5 font-medium">
          <Wrench className="h-3.5 w-3.5 text-[#FC8019]" />
          {traces.length} MCP tool call{traces.length === 1 ? "" : "s"}
          {blockedCount > 0 && (
            <span className="ml-1 inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
              <ShieldAlert className="h-3 w-3" />
              {blockedCount} blocked
            </span>
          )}
        </span>
        <span className="flex items-center gap-1 text-[11px] text-stone-400">
          {open ? "Hide trace" : "Show trace"}
          {open ? (
            <ChevronDown className="h-3.5 w-3.5" />
          ) : (
            <ChevronRight className="h-3.5 w-3.5" />
          )}
        </span>
      </button>

      {open && (
        <div className="space-y-2 border-t border-stone-200 p-2.5">
          {traces.map((trace, i) => {
            const errObj =
              !trace.ok &&
              trace.output &&
              typeof trace.output === "object" &&
              "error" in trace.output
                ? (trace.output as { error?: { code?: string; message?: string } }).error
                : null;
            return (
              <div
                key={`${trace.name}-${i}`}
                className={`rounded-lg border p-2 ${
                  trace.ok
                    ? "border-stone-200 bg-white"
                    : "border-rose-200 bg-rose-50/70"
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="flex items-center gap-1.5 font-mono font-semibold text-stone-800">
                    {trace.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <AlertTriangle className="h-3.5 w-3.5 text-rose-600" />
                    )}
                    {trace.name}
                  </span>
                  <span className="text-[10px] text-stone-400">
                    {trace.durationMs}ms
                  </span>
                </div>
                <pre className="overflow-x-auto rounded bg-stone-100 p-1.5 text-[10px] text-stone-700">
                  in: {JSON.stringify(trace.input)}
                </pre>
                {errObj ? (
                  <p className="mt-1 text-[11px] font-medium text-rose-700">
                    [{errObj.code}] {errObj.message}
                  </p>
                ) : (
                  <pre className="mt-1 max-h-28 overflow-auto rounded bg-stone-100 p-1.5 text-[10px] text-stone-600">
                    {JSON.stringify(trace.output, null, 2).slice(0, 700)}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
