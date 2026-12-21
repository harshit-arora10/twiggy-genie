"use client";

import React, { useState } from "react";
import { Check, Copy, KeyRound, Terminal } from "lucide-react";

export function McpSetupPanel() {
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://your-app.vercel.app";

  const mintToken = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/auth/token", { method: "POST" });
      const data = await res.json();
      if (res.ok && data.token) setToken(data.token);
    } finally {
      setBusy(false);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopied(key);
    setTimeout(() => setCopied(null), 1800);
  };

  const displayToken = token ?? "<YOUR_BEARER_TOKEN>";

  const mcpConfig = JSON.stringify(
    {
      mcpServers: {
        twiggy: {
          url: `${origin}/mcp`,
          headers: {
            Authorization: `Bearer ${displayToken}`,
          },
        },
      },
    },
    null,
    2
  );

  const curlEval = `curl -X POST ${origin}/api/eval/token \\
  -H "Content-Type: application/json" \\
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Bengaluru","budget":500}'`;

  const inspectorCmd = `npx @modelcontextprotocol/inspector`;

  return (
    <div className="space-y-4 max-w-3xl">
      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-stone-900">
              Connect Any AI Assistant via MCP
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Remote Streamable HTTP server at{" "}
              <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono text-[#E06506]">
                {origin}/mcp
              </code>{" "}
              with strict per-user Bearer token authentication.
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={mintToken}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#FC8019] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#E06506] disabled:opacity-50"
          >
            <KeyRound className="h-3.5 w-3.5" />
            {busy ? "Generating..." : "Mint Personal MCP Token"}
          </button>
        </div>

        {token && (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <code className="truncate font-mono text-xs text-emerald-900">
              {token}
            </code>
            <button
              type="button"
              onClick={() => copyText("tok", token)}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-medium text-white"
            >
              {copied === "tok" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
              {copied === "tok" ? "Copied" : "Copy"}
            </button>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-stone-900">
            Cursor / Claude Desktop Config
          </h3>
          <button
            type="button"
            onClick={() => copyText("cfg", mcpConfig)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-50"
          >
            {copied === "cfg" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            Copy JSON
          </button>
        </div>
        <pre className="overflow-x-auto rounded-xl bg-stone-900 p-3.5 text-xs text-stone-100">
          {mcpConfig}
        </pre>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-stone-900">
            <Terminal className="h-4 w-4 text-[#FC8019]" />
            Automated Eval Token Contract
          </h3>
          <button
            type="button"
            onClick={() => copyText("curl", curlEval)}
            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-[11px] font-medium text-stone-600 hover:bg-stone-50"
          >
            {copied === "curl" ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
            Copy curl
          </button>
        </div>
        <pre className="overflow-x-auto rounded-xl bg-stone-900 p-3.5 text-xs text-stone-100">
          {curlEval}
        </pre>
        <p className="text-xs text-stone-500">
          MCP Inspector: run <code className="rounded bg-stone-100 px-1.5 py-0.5 font-mono">{inspectorCmd}</code>, select <strong>Streamable HTTP</strong>, URL <code>{origin}/mcp</code>, and add the Bearer header.
        </p>
      </div>

      <div className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs">
        <h3 className="text-sm font-semibold text-stone-900 mb-2">
          Exposed MCP Tools
        </h3>
        <div className="grid sm:grid-cols-2 gap-2 text-xs">
          {[
            ["search_restaurants", "Filter by cuisine, diet, price, rating, ETA"],
            ["get_menu", "Sanitized menu with allergen & diet labels"],
            ["add_to_cart", "Guardrail-enforced cart addition"],
            ["view_cart", "Bill breakdown, GST, ETA & high-value flags"],
            ["preview_order", "Returns 10-min single-use confirmationId"],
            ["place_order", "Requires valid confirmationId (+ >₹2,000 ack)"],
            ["track_order", "Live lifecycle status & timeline"],
            ["cancel_order", "Cancel while PLACED or ACCEPTED"],
          ].map(([name, desc]) => (
            <div key={name} className="rounded-xl border border-stone-100 bg-stone-50 p-2.5">
              <p className="font-mono font-semibold text-stone-800">{name}</p>
              <p className="text-stone-500 mt-0.5">{desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
