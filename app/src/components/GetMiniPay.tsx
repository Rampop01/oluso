"use client";
// Shown when the page is opened outside MiniPay (e.g. Telegram's in-app browser).
import { useState } from "react";

const PLAY = "https://play.google.com/store/apps/details?id=com.opera.minipay";
const APPSTORE = "https://apps.apple.com/app/minipay-easy-global-wallet/id6504087257";
// Set once MiniPay lists Oluso in Discover. The link opens MiniPay, or offers the install if it's missing.
const APP_ID = process.env.NEXT_PUBLIC_MINIPAY_APP_ID;

function platform(): "android" | "ios" | "desktop" {
  const ua = navigator.userAgent;
  if (/android/i.test(ua)) return "android";
  if (/iphone|ipad|ipod/i.test(ua)) return "ios";
  return "desktop";
}

export function GetMiniPay() {
  const [os] = useState(platform);
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/m`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      (document.getElementById("oluso-link") as HTMLInputElement | null)?.select();
      document.execCommand("copy");
    }
    setCopied(true);
  }

  if (os === "desktop") {
    return (
      <div className="card p-5">
        <p className="font-medium">Open this on your phone</p>
        <p className="mt-1 text-sm text-ink-70">
          Oluso works with MiniPay on your phone. On a computer, a Celo wallet extension also works.
        </p>
      </div>
    );
  }

  return (
    <>
      {APP_ID && (
        <a className="btn btn-primary w-full" href={`https://link.minipay.xyz/miniapp?id=${APP_ID}`}>
          Open in MiniPay
        </a>
      )}

      <div className="card p-5">
        <span className="font-mono text-sm text-sky-deep">01</span>
        <p className="mt-1 font-medium">Don&apos;t have MiniPay yet?</p>
        <p className="mt-1 text-sm text-ink-70">
          It&apos;s a free dollar wallet. Sign up with your Google account and phone number in about a minute.
        </p>
        <a className="btn btn-primary mt-4 w-full" href={os === "ios" ? APPSTORE : PLAY} target="_blank" rel="noreferrer">
          Get MiniPay
        </a>
      </div>

      <div className="card p-5">
        <span className="font-mono text-sm text-sky-deep">02</span>
        <p className="mt-1 font-medium">Open this link inside MiniPay</p>
        <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-ink-70">
          <li>Copy the link below</li>
          <li>In MiniPay: Settings → About → tap the version number until developer mode turns on</li>
          <li>Developer settings → Load test page → paste</li>
        </ol>
        <input
          id="oluso-link"
          readOnly
          value={url}
          className="mt-4 w-full truncate rounded-lg border border-line bg-paper-dim px-3 py-2 font-mono text-xs text-ink-70"
          onFocus={(e) => e.currentTarget.select()}
        />
        <button className="btn btn-secondary mt-3 w-full" onClick={copy}>
          {copied ? "Copied ✓" : "Copy link"}
        </button>
      </div>
    </>
  );
}
