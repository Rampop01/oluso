import { botApi } from "@/lib/botApi";

// The member signed a link code in MiniPay; hand it to the bot.
export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > 10_000) return Response.json({ ok: false, error: "Too large." }, { status: 413 });
  return botApi("/claim", { method: "POST", body });
}
