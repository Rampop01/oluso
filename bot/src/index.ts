import { Bot, InlineKeyboard, type Context } from "grammy";
import { store, type Circle } from "./store.js";
import { classify } from "./llm.js";
import { startLinkApi, takeClaim } from "./link.js";
import { createPot, dripTestGas, potInfo, tick } from "./agent.js";

const token = process.env.TELEGRAM_BOT_TOKEN;
if (!token) throw new Error("TELEGRAM_BOT_TOKEN missing in .env");
const bot = new Bot(token);

const naira = (n: number) => "₦" + n.toLocaleString("en-NG");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const every = (d: number) => (d === 1 ? "every day" : d === 7 ? "every week" : `every ${d} days`);

const INTRO =
  "👋 I'm <b>Oluso</b>, your group's ajo guardian.\n\n" +
  "I run the ajo for you: collect contributions, draw a fair payout order, remind people, and pay each person their turn. " +
  "The pot sits in a contract on Celo that <b>nobody can take</b>: not the head, not me.\n\n" +
  "<i>Run by an agent. Guarded by the chain.</i>\n\n" +
  "To start, say something like: <code>Oluso, start an ajo, 3k every 2 days</code>";

function defaultName(ctx: Context) {
  const title = ctx.chat && "title" in ctx.chat ? (ctx.chat.title ?? "").trim() : "";
  if (!title) return "Our Ajo";
  return /\b(ajo|esusu|adashe|contribution)\b/i.test(title) ? title : `${title} Ajo`;
}

function isGroup(ctx: Context) {
  return ctx.chat?.type === "group" || ctx.chat?.type === "supergroup";
}

function card(c: Circle) {
  const pot = c.amountNgn * Math.max(c.members.length, 1);
  const lines = c.members.length
    ? c.members.map((m, i) => `<code>${String(i + 1).padStart(2, "0")}</code> ${esc(m.name)}${m.wallet ? " · 👛" : ""}`).join("\n")
    : "<i>No one yet. Tap Join.</i>";
  return (
    `<b>🫙 ${esc(c.name)}</b>\n` +
    `<code>${naira(c.amountNgn)}</code> each, ${every(c.intervalDays)}\n` +
    `Pot per round: <code>${naira(pot)}</code>\n\n` +
    `<b>Members (${c.members.length})</b>\n${lines}\n\n` +
    footer(c)
  );
}

function footer(c: Circle) {
  if (c.status === "linking") {
    const n = c.members.filter((m) => m.wallet).length;
    return `👛 <b>Wallets connected: ${n}/${c.members.length}</b>\nEveryone taps <b>Connect MiniPay</b> below. When all are in, I set up the pot on Celo and draw the order.`;
  }
  if (c.status === "confirming") return "🫙 The pot is live on Celo. Everyone taps <b>I'm in</b> in MiniPay, then I draw the order.";
  if (c.status === "drawing") return "🎲 Drawing the payout order from a future Celo block…";
  if (c.status === "active") return "🟢 Live. I'll post each round here.";
  if (c.status === "done") return "🏁 Complete. Everyone got their pot.";
  return "The payout order is drawn fairly from a future Celo block once everyone is in.";
}

function cardKeyboard(c: Circle, botUsername: string | undefined) {
  if (c.status === "inviting") return new InlineKeyboard().text("✋ Join", "join").text("🎲 Lock & draw", "draw");
  if (c.status === "linking")
    return new InlineKeyboard().url("👛 Connect MiniPay", `https://t.me/${botUsername ?? "Oluso_bot"}?start=link_${c.chatId}`);
  return undefined;
}

async function refreshCard(c: Circle) {
  if (!c.cardMessageId) return;
  try {
    await bot.api.editMessageText(c.chatId, c.cardMessageId, card(c), {
      parse_mode: "HTML",
      reply_markup: cardKeyboard(c, bot.botInfo.username),
    });
  } catch {
    /* unchanged or deleted */
  }
}

async function createAjo(ctx: Context, amount: number | null, interval: number | null, name: string | null) {
  const chatId = ctx.chat!.id;
  const existing = store.get(chatId);
  if (existing && existing.status !== "done") {
    await ctx.reply(`This group already has an ajo running: <b>${esc(existing.name)}</b>. Say "status" to see it.`, {
      parse_mode: "HTML",
    });
    return;
  }
  if (!amount || !interval) {
    await ctx.reply(
      "Sure! How much should each person put in, and how often?\nFor example: <code>Oluso, start an ajo, 3k every 2 days</code>",
      { parse_mode: "HTML" },
    );
    return;
  }
  const c: Circle = {
    chatId,
    name: name || defaultName(ctx),
    amountNgn: Math.round(amount),
    intervalDays: Math.max(1, Math.round(interval)),
    headTgId: ctx.from!.id,
    members: [],
    status: "inviting",
    promises: [],
    createdAt: Date.now(),
  };
  const msg = await ctx.reply(card(c), { parse_mode: "HTML", reply_markup: cardKeyboard(c, ctx.me.username) });
  c.cardMessageId = msg.message_id;
  store.put(c);
}

async function addMember(ctx: Context): Promise<string> {
  const c = store.get(ctx.chat!.id);
  if (!c) return "There's no ajo here yet. Start one first.";
  if (c.status !== "inviting") return "Members are already locked for this ajo.";
  const u = ctx.from!;
  if (c.members.some((m) => m.tgId === u.id)) return "You're already in 👍";
  const known = store.user(u.id)?.wallet;
  const taken = known && c.members.some((m) => m.wallet?.toLowerCase() === known.toLowerCase());
  c.members.push({ tgId: u.id, name: u.first_name, username: u.username, wallet: taken ? undefined : known, joinedAt: Date.now() });
  store.put(c);
  await refreshCard(c);
  return `Welcome, ${u.first_name}! 🎉`;
}

async function status(ctx: Context) {
  const c = store.get(ctx.chat!.id);
  if (!c) return ctx.reply("No ajo in this group yet. Say: <code>Oluso, start an ajo, 3k weekly</code>", { parse_mode: "HTML" });
  const open = c.promises.filter((p) => !p.done);
  const promises = open.length
    ? "\n\n<b>Promises</b>\n" + open.map((p) => `• ${esc(p.name)}: “${esc(p.text)}”`).join("\n")
    : "";
  await ctx.reply(card(c) + promises, { parse_mode: "HTML" });
}

// ------------------------------------------------------------------ handlers

bot.command("start", async (ctx) => {
  if (isGroup(ctx)) return ctx.reply(INTRO, { parse_mode: "HTML" });
  const m = /^link_(-?\d+)$/.exec(ctx.match);
  if (m) return sendGuide(ctx, Number(m[1]));
  const w = /^w_([A-Za-z0-9_-]{16,40})$/.exec(ctx.match);
  if (w) return finishLink(ctx, w[1]);
  const kb = new InlineKeyboard().url("➕ Add Oluso to your group", `https://t.me/${ctx.me.username}?startgroup=ajo`);
  await ctx.reply(INTRO, { parse_mode: "HTML", reply_markup: kb });
});
bot.command("help", (ctx) => ctx.reply(INTRO, { parse_mode: "HTML" }));
bot.command("status", (ctx) => (isGroup(ctx) ? status(ctx) : ctx.reply("Use this inside your ajo group.")));
bot.command("join", async (ctx) => {
  if (isGroup(ctx)) await ctx.reply(await addMember(ctx));
});
bot.command("newajo", async (ctx) => {
  if (!isGroup(ctx)) return ctx.reply("Add me to your group first, then start the ajo there.");
  const intent = await classify(`start an ajo ${ctx.match}`, true);
  if (intent.intent === "create_ajo") return createAjo(ctx, intent.amount_ngn, intent.interval_days, intent.name);
  return createAjo(ctx, null, null, null);
});

bot.on("my_chat_member", async (ctx) => {
  const s = ctx.myChatMember.new_chat_member.status;
  if ((s === "member" || s === "administrator") && isGroup(ctx)) {
    await ctx.reply(INTRO, { parse_mode: "HTML" });
  }
});

bot.callbackQuery("join", async (ctx) => {
  const text = await addMember(ctx);
  await ctx.answerCallbackQuery({ text });
});

bot.callbackQuery("draw", async (ctx) => {
  const c = store.get(ctx.chat!.id);
  if (!c) return ctx.answerCallbackQuery();
  if (ctx.from.id !== c.headTgId) return ctx.answerCallbackQuery({ text: "Only the person who started the ajo can lock it.", show_alert: true });
  if (c.members.length < 2) return ctx.answerCallbackQuery({ text: "You need at least 2 members.", show_alert: true });
  if (c.status !== "inviting") return ctx.answerCallbackQuery();
  c.status = "linking";
  store.put(c);
  await refreshCard(c);
  await ctx.answerCallbackQuery({ text: "Members locked ✅" });
  const missing = c.members.filter((m) => !m.wallet);
  if (!missing.length) return everyoneConnected(c);
  await ctx.reply(
    `🔒 <b>${esc(c.name)}</b> is locked with ${c.members.length} members.\n\n` +
      `${missing.map((m) => esc(m.name)).join(", ")}: tap <b>👛 Connect MiniPay</b> on the card above. It takes a minute, once. After that I remember your wallet.`,
    { parse_mode: "HTML" },
  );
});

const appUrl = () => process.env.APP_URL ?? "http://localhost:3010";

/** Private-chat guide: one fixed address for everyone, set up once in MiniPay. */
async function sendGuide(ctx: Context, chatId: number) {
  const c = store.get(chatId);
  const me = c?.members.find((m) => m.tgId === ctx.from!.id);
  if (!c || !me) return ctx.reply("I couldn't find you in that ajo. Join it in the group first.");
  if (me.wallet) {
    return ctx.reply(`You're already connected with <code>${me.wallet.slice(0, 6)}…${me.wallet.slice(-4)}</code> ✅ Nothing to do.`, {
      parse_mode: "HTML",
    });
  }
  await ctx.reply(
    `Hi ${esc(me.name)} 👋 Let's connect your MiniPay for <b>${esc(c.name)}</b>. You only do this once.\n\n` +
      `<code>01</code> Open <b>MiniPay</b>. No MiniPay yet? Get it free below.\n` +
      `<code>02</code> Settings → About → tap the version number until developer mode turns on\n` +
      `<code>03</code> Developer settings → <b>Load test page</b> → paste this (tap it to copy):\n\n` +
      `<code>${esc(appUrl())}/m</code>\n\n` +
      `<code>04</code> Tap <b>Link my Telegram</b>. It brings you back here. Done ✅`,
    {
      parse_mode: "HTML",
      reply_markup: new InlineKeyboard()
        .url("Get MiniPay (Android)", "https://play.google.com/store/apps/details?id=com.opera.minipay")
        .row()
        .url("Get MiniPay (iPhone)", "https://apps.apple.com/app/minipay-easy-global-wallet/id6504087257"),
    },
  );
}

/** The member tapped Start after signing in MiniPay. */
async function finishLink(ctx: Context, code: string) {
  const wallet = takeClaim(code);
  if (!wallet) return ctx.reply("That link expired. Open Oluso in MiniPay and tap Link my Telegram again.");
  const u = ctx.from!;
  const owner = store.userByWallet(wallet);
  if (owner && owner.tgId !== u.id) return ctx.reply("That wallet is already linked to someone else. Each person needs their own MiniPay.");
  store.putUser({ tgId: u.id, name: u.first_name, wallet, linkedAt: Date.now() });
  void dripTestGas(wallet)
    .then(async (sent) => { if (sent) await ctx.reply("⛽ Testnet: I sent you 0.05 test CELO for fees."); })
    .catch((e) => console.error("drip", e));

  const joined: string[] = [];
  for (const c of store.all()) {
    if (c.status !== "inviting" && c.status !== "linking") continue;
    const me = c.members.find((m) => m.tgId === u.id);
    if (!me || me.wallet?.toLowerCase() === wallet.toLowerCase()) continue;
    if (c.members.some((m) => m.tgId !== u.id && m.wallet?.toLowerCase() === wallet.toLowerCase())) continue;
    me.wallet = wallet;
    store.put(c);
    joined.push(c.name);
    await refreshCard(c);
    if (c.status === "linking") {
      const n = c.members.filter((m) => m.wallet).length;
      await bot.api.sendMessage(c.chatId, `👛 ${esc(me.name)} is connected (${n}/${c.members.length}).`, { parse_mode: "HTML" });
      if (n === c.members.length) await everyoneConnected(c);
    }
  }
  await ctx.reply(
    `✅ Your MiniPay <code>${wallet.slice(0, 6)}…${wallet.slice(-4)}</code> is linked, ${esc(u.first_name)}.` +
      (joined.length ? `\nI've added it to: <b>${joined.map(esc).join(", ")}</b>.` : "") +
      `\n\nYou won't need to do this again. Your payouts land in this wallet.`,
    { parse_mode: "HTML" },
  );
}

async function everyoneConnected(c: Circle) {
  await bot.api.sendMessage(c.chatId, `✅ Everyone in <b>${esc(c.name)}</b> is connected. Creating your pot on Celo now…`, {
    parse_mode: "HTML",
  });
  await createPot(bot.api, c);
}

/** What the MiniPay app shows for a wallet. */
function lookupWallet(wallet: `0x${string}`) {
  const user = store.userByWallet(wallet);
  if (!user) return { linked: false };
  const ajos = store
    .all()
    .filter((c) => c.members.some((m) => m.tgId === user.tgId))
    .map((c) => ({
      potId: c.potId ?? null,
      name: c.name,
      amountNgn: c.amountNgn,
      intervalDays: c.intervalDays,
      status: c.status,
      members: c.members.map((m) => ({ name: m.name, wallet: m.wallet ?? null, connected: !!m.wallet, you: m.tgId === user.tgId })),
    }));
  return { linked: true, name: user.name, wallet: user.wallet, ajos, chain: potInfo() };
}

const PAY_HINT = /\b(pay|paid|send|sent|transfer|remit|contribution|contri|money|owo)\b/i;

bot.on("message:text", async (ctx) => {
  if (!isGroup(ctx)) {
    return ctx.reply("Add me to your ajo group and I'll take it from there.", {
      reply_markup: new InlineKeyboard().url("➕ Add to group", `https://t.me/${ctx.me.username}?startgroup=ajo`),
    });
  }
  const text = ctx.message.text;
  if (text.startsWith("/")) return;
  const addressed =
    /\boluso\b/i.test(text) ||
    ctx.message.reply_to_message?.from?.id === ctx.me.id ||
    text.includes(`@${ctx.me.username}`);
  const c = store.get(ctx.chat.id);
  const watchPromises = !!c && c.status !== "done" && c.members.some((m) => m.tgId === ctx.from.id) && PAY_HINT.test(text);
  if (!addressed && !watchPromises) return;

  const intent = await classify(text, addressed);
  switch (intent.intent) {
    case "create_ajo":
      return createAjo(ctx, intent.amount_ngn, intent.interval_days, intent.name);
    case "join":
      return ctx.reply(await addMember(ctx), { reply_parameters: { message_id: ctx.message.message_id } });
    case "status":
      return status(ctx);
    case "help":
      return ctx.reply(INTRO, { parse_mode: "HTML" });
    case "promise_to_pay": {
      if (!c) return;
      c.promises.push({
        tgId: ctx.from.id,
        name: ctx.from.first_name,
        text,
        dueAt: intent.hours_from_now ? Date.now() + intent.hours_from_now * 3600_000 : undefined,
        createdAt: Date.now(),
      });
      store.put(c);
      const when = intent.when_text ? ` ${intent.when_text}` : "";
      return ctx.reply(`Noted, ${ctx.from.first_name} 📝 I'll remind you${when}.`, {
        reply_parameters: { message_id: ctx.message.message_id },
      });
    }
    case "swap_request":
      return ctx.reply(
        `Got it${intent.with_name ? `, swap with ${intent.with_name}` : ""}. Swaps open once the order is drawn, and both people must agree.`,
        { reply_parameters: { message_id: ctx.message.message_id } },
      );
    default:
      if (addressed) {
        return ctx.reply("I'm here 👋 Ask me to start an ajo, show the status, or explain how it works.");
      }
  }
});

bot.catch((err) => console.error("bot error", err.error));

await bot.api.setMyCommands([
  { command: "newajo", description: "Start an ajo, e.g. /newajo 3k every 2 days" },
  { command: "join", description: "Join this group's ajo" },
  { command: "status", description: "Who is in, who has paid, whose turn" },
  { command: "help", description: "What Oluso does" },
]);
await bot.init();
startLinkApi(lookupWallet);
setInterval(() => void tick(bot.api), 6_000);
console.log("Oluso bot running as @" + bot.botInfo.username);
bot.start({ allowed_updates: ["message", "callback_query", "my_chat_member"] });
