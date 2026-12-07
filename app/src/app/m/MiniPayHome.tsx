"use client";
import { useCallback, useEffect, useState } from "react";
import { useWallet } from "@/lib/useWallet";
import { BOT_USERNAME, claimMessage, short } from "@/lib/chain";
import { GetMiniPay } from "@/components/GetMiniPay";
import { AjoActions } from "./AjoActions";
import type { ChainInfo } from "@/lib/onchain";
import type { Hex } from "viem";

type Ajo = {
  potId: number | null;
  name: string;
  amountNgn: number;
  intervalDays: number;
  status: "inviting" | "linking" | "confirming" | "drawing" | "active" | "done";
  members: { name: string; wallet: string | null; connected: boolean; you: boolean }[];
};
type Me = { linked: false } | { linked: true; name: string; wallet: Hex; ajos: Ajo[]; chain: ChainInfo };

const naira = (n: number) => "₦" + n.toLocaleString("en-NG");
const every = (d: number) => (d === 1 ? "every day" : d === 7 ? "every week" : `every ${d} days`);
const STATUS: Record<Ajo["status"], [string, string]> = {
  inviting: ["Joining", "pill-wait"],
  linking: ["Connecting wallets", "pill-turn"],
  confirming: ["Confirm you're in", "pill-turn"],
  drawing: ["Drawing order", "pill-turn"],
  active: ["Live", "pill-paid"],
  done: ["Finished", "pill-wait"],
};

function randomCode() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function MiniPayHome() {
  const { address, hasWallet, connect, client, error: walletError } = useWallet();
  const [me, setMe] = useState<Me | null>(null);
  const [busy, setBusy] = useState(false);
  const [tgLink, setTgLink] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (a: string) => {
    const r = await fetch(`/api/me?address=${a}`);
    if (r.ok) setMe((await r.json()) as Me);
    else setError("Oluso is offline right now. Try again in a minute.");
  }, []);

  useEffect(() => {
    if (!address) return;
    const first = setTimeout(() => void load(address), 0);
    // Coming back from Telegram after linking: refresh.
    const onShow = () => document.visibilityState === "visible" && void load(address);
    document.addEventListener("visibilitychange", onShow);
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [address, load]);

  async function linkTelegram() {
    setError(null);
    const a = address ?? (await connect());
    const wc = client();
    if (!a || !wc) return setError("Couldn't reach your wallet.");
    setBusy(true);
    try {
      const code = randomCode();
      const signature = await wc.signMessage({ account: a, message: claimMessage(code) });
      const r = await fetch("/api/claim", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: a, signature, code }),
      });
      const data = (await r.json()) as { ok: boolean; error?: string };
      if (!data.ok) throw new Error(data.error ?? "Couldn't link.");
      const url = `https://t.me/${BOT_USERNAME}?start=w_${code}`;
      setTgLink(url);
      window.location.href = url;
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0] : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (hasWallet === false) return <GetMiniPay />;
  if (hasWallet === null || (address && !me && !error)) return <div className="card h-48 animate-pulse" />;

  if (!me?.linked) {
    return (
      <>
        <section className="card grid-paper p-6">
          <p className="label">One-time setup</p>
          <h1 className="mt-2 text-2xl font-semibold leading-tight">Link this wallet to your Telegram</h1>
          <p className="mt-2 text-ink-70">
            So Oluso knows this MiniPay is yours. Your contributions come from here and your pot lands here.
          </p>
          {address && <p className="mt-4 font-mono text-sm text-ink-50">{short(address)}</p>}
        </section>
        <button className="btn btn-primary w-full" onClick={linkTelegram} disabled={busy}>
          {busy ? "Approve in your wallet…" : "Link my Telegram"}
        </button>
        <p className="text-center text-sm text-ink-50">You&apos;ll approve a free signature. No money moves.</p>
        {tgLink && (
          <a className="btn btn-secondary w-full" href={tgLink}>
            Open Telegram
          </a>
        )}
        {(error || walletError) && <Err text={error ?? walletError ?? ""} />}
      </>
    );
  }

  return (
    <>
      <section className="card grid-paper p-6">
        <p className="label">Linked ✓ {address && short(address)}</p>
        <h1 className="mt-2 text-2xl font-semibold">Hi {me.name} 👋</h1>
        <p className="mt-1 text-ink-70">
          {me.ajos.length ? "Here's your ajo." : "You're set. Join an ajo in Telegram and it shows up here."}
        </p>
      </section>

      {me.ajos.map((a) => {
        const [label, pill] = STATUS[a.status];
        return (
          <section key={a.name} className="card p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">{a.name}</h2>
                <p className="text-sm text-ink-50">
                  <span className="font-mono">{naira(a.amountNgn)}</span> {every(a.intervalDays)}
                </p>
              </div>
              <span className={`pill ${pill}`}>{label}</span>
            </div>
            <div className="mt-4 rounded-lg bg-paper-dim p-4">
              <p className="label">Pot per round</p>
              <p className="mt-1 font-mono text-2xl">{naira(a.amountNgn * a.members.length)}</p>
            </div>
            <ul className="mt-4 divide-y divide-line">
              {a.members.map((m, i) => (
                <li key={i} className="flex items-center gap-3 py-2">
                  <span className="font-mono text-xs text-sky-deep">{String(i + 1).padStart(2, "0")}</span>
                  <span className="flex-1">
                    {m.name}
                    {m.you && <span className="text-ink-50"> (you)</span>}
                  </span>
                  <span className={`pill ${m.connected ? "pill-paid" : "pill-wait"}`}>{m.connected ? "Ready" : "Waiting"}</span>
                </li>
              ))}
            </ul>
            {a.potId !== null && address && me.chain.pot && (
              <AjoActions
                info={me.chain}
                me={address}
                potId={a.potId}
                members={a.members.length}
                nameOf={(w) => a.members.find((m) => m.wallet?.toLowerCase() === w.toLowerCase())?.name ?? short(w)}
              />
            )}
          </section>
        );
      })}
      {error && <Err text={error} />}
    </>
  );
}

function Err({ text }: { text: string }) {
  return <p className="rounded-lg bg-late-tint px-4 py-3 text-sm text-late">{text}</p>;
}
