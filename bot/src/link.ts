// Linking a Telegram user to their MiniPay wallet, with no typing:
//  1. In MiniPay, the Oluso app makes a random code and the member signs
//     "Oluso: link this wallet to my Telegram. Code <code>" (proves they own the wallet).
//  2. The bot keeps <code> -> wallet for 15 minutes.
//  3. The app opens t.me/Oluso_bot?start=w_<code>. Telegram tells the bot who tapped Start,
//     so the bot now knows which Telegram user owns which wallet.
import { createServer } from "node:http";
import { getAddress, isAddress, verifyMessage } from "viem";

const SECRET = process.env.LINK_SECRET ?? "";
if (!SECRET) throw new Error("LINK_SECRET missing in .env");

const CLAIM_TTL = 15 * 60_000;
const claims = new Map<string, { wallet: `0x${string}`; exp: number }>();

/** Must match app/src/lib/chain.ts claimMessage exactly. */
export const claimMessage = (code: string) => `Oluso: link this wallet to my Telegram. Code ${code}`;

export function takeClaim(code: string): `0x${string}` | null {
  const c = claims.get(code);
  claims.delete(code);
  return c && c.exp > Date.now() ? c.wallet : null;
}

async function claim(body: { address?: string; signature?: `0x${string}`; code?: string }) {
  const { address, signature, code } = body;
  if (!code || !/^[A-Za-z0-9_-]{16,40}$/.test(code)) return { ok: false, error: "Bad code." };
  if (!address || !isAddress(address) || !signature) return { ok: false, error: "Bad wallet." };
  const wallet = getAddress(address);
  const valid = await verifyMessage({ address: wallet, message: claimMessage(code), signature }).catch(() => false);
  if (!valid) return { ok: false, error: "The wallet signature didn't match." };
  for (const [k, v] of claims) if (v.exp < Date.now()) claims.delete(k);
  claims.set(code, { wallet, exp: Date.now() + CLAIM_TTL });
  return { ok: true };
}

/** Small JSON API the Next.js app calls server-to-server. */
export function startLinkApi(lookup: (wallet: `0x${string}`) => unknown) {
  const port = Number(process.env.BOT_API_PORT ?? 8787);
  createServer(async (req, res) => {
    const send = (code: number, data: unknown) => {
      res.writeHead(code, { "Content-Type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (req.headers["x-oluso-key"] !== SECRET) return send(401, { ok: false, error: "unauthorized" });
    const url = new URL(req.url ?? "/", "http://x");
    try {
      if (req.method === "POST" && url.pathname === "/claim") {
        let raw = "";
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 10_000) return send(413, { ok: false });
        }
        const r = await claim(JSON.parse(raw));
        return send(r.ok ? 200 : 400, r);
      }
      if (req.method === "GET" && url.pathname === "/me") {
        const a = url.searchParams.get("address") ?? "";
        if (!isAddress(a)) return send(400, { ok: false });
        return send(200, lookup(getAddress(a)));
      }
      send(404, { ok: false });
    } catch (e) {
      console.error("link api", e);
      send(500, { ok: false, error: "Something went wrong." });
    }
  }).listen(port, process.env.BOT_API_HOST ?? "127.0.0.1", () => console.log(`Link API on port ${port}`));
}
