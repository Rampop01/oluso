// Server-only: talks to the Oluso bot's private API.
export async function botApi(path: string, init?: RequestInit) {
  try {
    const res = await fetch(`${process.env.BOT_API_URL}${path}`, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        "x-oluso-key": process.env.LINK_SECRET ?? "",
        "ngrok-skip-browser-warning": "1",
      },
      cache: "no-store",
    });
    return Response.json(await res.json(), { status: res.status });
  } catch (e) {
    let host = "unset";
    try {
      host = new URL(process.env.BOT_API_URL ?? "").host;
    } catch {}
    console.error("botApi", host, e);
    return Response.json(
      { ok: false, error: "Oluso is offline right now. Try again in a minute.", debug: `${host}: ${String((e as Error)?.cause ?? e)}` },
      { status: 502 },
    );
  }
}
