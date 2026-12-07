"use client";
import { useCallback, useEffect, useState } from "react";
import type { Hex } from "viem";
import { joinPot, mintTestNaira, payRound, readPot, type ChainInfo, type PotView } from "@/lib/onchain";
import { short } from "@/lib/chain";

const fmt = (usd: boolean) => (units: bigint) =>
  usd ? `$${(Number(units) / 1e6).toFixed(2)} USD₮` : "₦" + Number(units / 1_000_000n).toLocaleString("en-NG");
const when = (unix: number) =>
  new Date(unix * 1000).toLocaleString("en-NG", { weekday: "short", hour: "numeric", minute: "2-digit" });

type Props = { info: ChainInfo; me: Hex; potId: number; members: number; nameOf: (w: string) => string };

export function AjoActions({ info, me, potId, members, nameOf }: Props) {
  const [v, setV] = useState<PotView | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [done, setDone] = useState<{ text: string; hash: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setV(await readPot(info, me, potId));
    } catch {
      setError("Couldn't read the pot from Celo. Pull to refresh.");
    }
  }, [info, me, potId]);

  useEffect(() => {
    const t = setTimeout(() => void refresh(), 0);
    const i = setInterval(() => void refresh(), 8_000);
    return () => {
      clearTimeout(t);
      clearInterval(i);
    };
  }, [refresh]);

  async function act(label: string, fn: () => Promise<string>, success: string) {
    setError(null);
    setDone(null);
    setBusy(label);
    try {
      const hash = await fn();
      setDone({ text: success, hash });
      await refresh();
    } catch (e) {
      const msg = e instanceof Error ? e.message.split("\n")[0] : "Something went wrong.";
      setError(/reject|denied|cancel/i.test(msg) ? "You cancelled it. Nothing was sent." : msg);
    } finally {
      setBusy(null);
    }
  }

  if (!v) return <div className="mt-4 h-14 animate-pulse rounded-lg bg-paper-dim" />;

  const testnet = info.network === "testnet";
  const naira = fmt(!testnet);
  const short_ = v.balance < v.amount;
  let body: React.ReactNode = null;

  if (v.status === 0) {
    body = v.joined ? (
      <p className="text-sm text-ink-70">You&apos;re in ✓ Waiting for the others, then the draw.</p>
    ) : (
      <button className="btn btn-primary w-full" disabled={!!busy} onClick={() => act("join", () => joinPot(info, me, potId), "You're in! 🎉")}>
        {busy ? "Confirm in MiniPay…" : "I'm in"}
      </button>
    );
  } else if (v.status === 1) {
    body = <p className="text-sm text-ink-70">🎲 Drawing the order from a future Celo block…</p>;
  } else if (v.status === 2) {
    const roundsLeft = members - v.round;
    body = (
      <>
        <div className="flex items-center justify-between text-sm">
          <span className="label">Round {String(v.round + 1).padStart(2, "0")}</span>
          <span className="text-ink-50">closes {when(v.deadline)}</span>
        </div>
        {v.next && (
          <p className="mt-2 text-sm text-ink-70">
            This pot goes to <b>{v.next.toLowerCase() === me.toLowerCase() ? "you 🎉" : nameOf(v.next)}</b>
          </p>
        )}
        <div className="mt-3">
          {v.paid ? (
            <span className="pill pill-paid">Paid this round ✓</span>
          ) : short_ && testnet ? (
            <button className="btn btn-secondary w-full" disabled={!!busy} onClick={() => act("mint", () => mintTestNaira(info, me), "Added ₦50,000 test naira")}>
              {busy ? "Confirm in MiniPay…" : "Get test naira (testnet)"}
            </button>
          ) : short_ ? (
            <p className="text-sm text-late">You need {naira(v.amount)} in your MiniPay to pay this round.</p>
          ) : (
            <button
              className="btn btn-primary w-full"
              disabled={!!busy}
              onClick={() => act("pay", () => payRound(info, me, potId, v.amount, roundsLeft), "Paid ✓ Oluso will post it in the group.")}
            >
              {busy ? "Confirm in MiniPay…" : `Pay ${naira(v.amount)}`}
            </button>
          )}
        </div>
      </>
    );
  } else {
    body = <span className="pill pill-wait">Complete</span>;
  }

  return (
    <div className="mt-4 rounded-lg border border-line p-4">
      {body}
      <p className="mt-3 font-mono text-xs text-ink-50">
        Your balance: {naira(v.balance)}
        {testnet && " · testnet"} · {short(me)}
      </p>
      {done && (
        <p className="mt-2 text-sm text-money">
          {done.text}{" "}
          <a className="underline" href={`${info.explorer}/tx/${done.hash}`} target="_blank" rel="noreferrer">
            receipt
          </a>
        </p>
      )}
      {error && <p className="mt-2 rounded-lg bg-late-tint px-3 py-2 text-sm text-late">{error}</p>}
    </div>
  );
}
