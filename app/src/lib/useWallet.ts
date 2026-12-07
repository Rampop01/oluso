"use client";
// MiniPay injects window.ethereum (isMiniPay) and connects without a prompt.
// Any other injected wallet works too, which helps when testing on desktop.
import { useCallback, useEffect, useState } from "react";
import { createWalletClient, custom, getAddress, type EIP1193Provider, type WalletClient } from "viem";
import { chain } from "./chain";

type Eth = EIP1193Provider & { isMiniPay?: boolean };

function provider(): Eth | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { ethereum?: Eth }).ethereum;
}

export function useWallet() {
  const [address, setAddress] = useState<`0x${string}` | null>(null);
  // null until we've looked in the browser.
  const [hasWallet, setHasWallet] = useState<boolean | null>(null);
  const [isMiniPay, setIsMiniPay] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const connect = useCallback(async () => {
    const eth = provider();
    if (!eth) return null;
    try {
      const accounts = (await eth.request({ method: "eth_requestAccounts" })) as string[];
      const a = accounts[0] ? getAddress(accounts[0]) : null;
      setAddress(a);
      return a;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't connect the wallet.");
      return null;
    }
  }, []);

  useEffect(() => {
    // Wallets can inject window.ethereum a moment after load, so look a few times.
    let done = false;
    const look = (final: boolean) => {
      if (done) return;
      const eth = provider();
      if (!eth && !final) return;
      done = true;
      setHasWallet(!!eth);
      setIsMiniPay(!!eth?.isMiniPay);
      // MiniPay: connect straight away, no button needed.
      if (eth?.isMiniPay) void connect();
    };
    const timers = [0, 300].map((ms) => setTimeout(() => look(false), ms));
    timers.push(setTimeout(() => look(true), 1000));
    return () => timers.forEach(clearTimeout);
  }, [connect]);

  const client = useCallback((): WalletClient | null => {
    const eth = provider();
    if (!eth || !address) return null;
    return createWalletClient({ account: address, chain, transport: custom(eth) });
  }, [address]);

  return { address, isMiniPay, hasWallet, error, connect, client };
}
