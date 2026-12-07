"use client";
// Inside MiniPay, the marketing page isn't useful: go straight to the app screen.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function MiniPayRedirect() {
  const router = useRouter();
  useEffect(() => {
    const eth = (window as unknown as { ethereum?: { isMiniPay?: boolean } }).ethereum;
    if (eth?.isMiniPay) router.replace("/m");
  }, [router]);
  return null;
}
