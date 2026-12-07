import { botApi } from "@/lib/botApi";

// Is this wallet linked to a Telegram user, and which ajos are they in?
export async function GET(request: Request) {
  const address = new URL(request.url).searchParams.get("address") ?? "";
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) return Response.json({ ok: false }, { status: 400 });
  return botApi(`/me?address=${address}`);
}
