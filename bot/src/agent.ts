// Oluso's onchain side. The agent wallet creates each pot, then watches the chain and acts:
// draws once everyone is in, announces payments, reminds, and triggers payouts.
// It never holds members' money: the OlusoPot contract does.
import { parseEventLogs, type Hex } from "viem";
import type { Api } from "grammy";
import { chain, clients, explorer, NETWORK, retry } from "./chain.js";
import { olusoPotAbi } from "./olusoPotAbi.js";
import { store, type Circle } from "./store.js";

const KEY = (NETWORK === "mainnet" ? process.env.AGENT_KEY : process.env.TESTNET_DEPLOYER_KEY) as Hex | undefined;
const POT = (NETWORK === "mainnet" ? process.env.MAINNET_OLUSO_POT : process.env.TESTNET_OLUSO_POT) as Hex | undefined;
const TOKEN = (NETWORK === "mainnet" ? process.env.MAINNET_NAIRA_TOKEN : process.env.TESTNET_NAIRA_TOKEN) as Hex | undefined;
const DECIMALS = 6n;

export const agentReady = !!(KEY && POT && TOKEN);
const c0 = KEY ? clients(KEY) : null;

enum S {
  Inviting,
  Drawing,
  Active,
  Done,
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const naira = (n: number) => "₦" + n.toLocaleString("en-NG");
// Mainnet pots hold USD₮ (what members already have in MiniPay); the naira amount is converted at NGN_PER_USD.
const USD = NETWORK === "mainnet";
const RATE = Number(process.env.NGN_PER_USD ?? 1500);
const units = (ngn: number) => (USD ? BigInt(Math.round((ngn / RATE) * 1e6)) : BigInt(ngn) * 10n ** DECIMALS);
const money = (u: bigint) => (USD ? `$${(Number(u) / 1e6).toFixed(2)} USD₮` : naira(Number(u / 10n ** DECIMALS)));
const txLink = (hash: string, text = "view on Celo") => `<a href="${explorer}/tx/${hash}">${text}</a>`;
const appLink = () => `${process.env.APP_URL ?? ""}/m`;
const when = (unix: number) =>
  new Date(unix * 1000).toLocaleString("en-NG", { timeZone: "Africa/Lagos", weekday: "short", hour: "numeric", minute: "2-digit" });

function nameOf(c: Circle, wallet: string) {
  return c.members.find((m) => m.wallet?.toLowerCase() === wallet.toLowerCase())?.name ?? wallet.slice(0, 8);
}
function mention(c: Circle, wallet: string) {
  const m = c.members.find((x) => x.wallet?.toLowerCase() === wallet.toLowerCase());
  return m ? `<a href="tg://user?id=${m.tgId}">${esc(m.name)}</a>` : wallet.slice(0, 8);
}

async function write(fn: string, args: unknown[]) {
  const { wallet, account, publicClient } = c0!;
  const hash = (await wallet.writeContract({ address: POT!, abi: olusoPotAbi, functionName: fn, args, chain, account } as never)) as Hex;
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${fn} reverted: ${hash}`);
  return receipt;
}

/** Round length: the ajo's interval, or ROUND_SECONDS for quick tests. */
function roundSeconds(c: Circle) {
  return Number(process.env.ROUND_SECONDS) || c.intervalDays * 86_400;
}

/** Called once every member has linked a wallet. */
export async function createPot(api: Api, c: Circle) {
  if (!agentReady) {
    await api.sendMessage(c.chatId, "⚠️ My Celo wallet isn't set up yet, so I can't create the pot. The builder has been told.");
    return;
  }
  if (c.potId !== undefined || c.chain?.creating) return;
  const secs = roundSeconds(c);
  c.chain = { network: NETWORK, roundSeconds: secs, joined: [], round: 0, paid: [], creating: true };
  store.put(c);
  try {
    const members = c.members.map((m) => m.wallet!) as Hex[];
    const amount = units(c.amountNgn);
    const grace = BigInt(Math.min(86_400, Math.max(30, Math.floor(secs / 2))));
    const r = await write("createCircle", [TOKEN, amount, BigInt(secs), grace, c0!.account.address, members]);
    const id = parseEventLogs({ abi: olusoPotAbi, logs: r.logs, eventName: "CircleCreated" })[0].args.id;
    c.potId = Number(id);
    c.status = "confirming";
    c.chain.creating = false;
    store.put(c);
    await api.sendMessage(
      c.chatId,
      `🫙 <b>The pot is live on Celo</b> (${txLink(r.transactionHash)}).\n\n` +
        `Nobody can take money out of it, not the head and not me. It only pays the person whose turn it is.\n\n` +
        `Last step before the draw: everyone opens Oluso in MiniPay and taps <b>I'm in</b>.\n<code>${esc(appLink())}</code>`,
      { parse_mode: "HTML", link_preview_options: { is_disabled: true } },
    );
  } catch (e) {
    console.error("createPot", e);
    c.chain.creating = false;
    store.put(c);
    await api.sendMessage(c.chatId, "⚠️ I couldn't create the pot on Celo just now. I'll let the builder know.");
  }
}

let busy = false;

/** Look at every live pot and act. Runs every few seconds. */
export async function tick(api: Api) {
  if (!agentReady || busy) return;
  busy = true;
  try {
    for (const c of store.all()) {
      if (c.potId === undefined || !c.chain || c.chain.network !== NETWORK || c.status === "done") continue;
      try {
        await step(api, c);
      } catch (e) {
        console.error(`tick ${c.name}`, e instanceof Error ? e.message.split("\n")[0] : e);
      }
    }
  } finally {
    busy = false;
  }
}

async function step(api: Api, c: Circle) {
  const pc = c0!.publicClient;
  const id = BigInt(c.potId!);
  // Read everything at one block, 2 behind the tip: every public RPC node has it.
  const blockNumber = (await retry(() => pc.getBlockNumber())) - 2n;
  const read = <T>(functionName: string, args: unknown[]) =>
    retry(() => pc.readContract({ address: POT!, abi: olusoPotAbi, functionName, args, blockNumber } as never) as Promise<T>);
  const circle = await read<{ status: number; round: number; drawBlock: bigint; startTime: bigint; amount: bigint; roundDuration: bigint; grace: bigint }>("getCircle", [id]);
  const st = c.chain!;
  const wallets = c.members.map((m) => m.wallet!) as Hex[];
  const n = wallets.length;

  if (circle.status === S.Inviting) {
    for (const w of wallets) {
      if (st.joined.includes(w.toLowerCase())) continue;
      if (!(await read<boolean>("joined", [id, w]))) continue;
      st.joined.push(w.toLowerCase());
      store.put(c);
      await api.sendMessage(c.chatId, `✅ ${esc(nameOf(c, w))} is in (${st.joined.length}/${n}).`, { parse_mode: "HTML" });
    }
    if (st.joined.length === n) {
      const r = await write("armDraw", [id]);
      c.status = "drawing";
      store.put(c);
      await api.sendMessage(
        c.chatId,
        `🎲 Everyone's in. The payout order will come from Celo block <b>#${Number(r.blockNumber) + 3}</b>, a block nobody has seen yet. ${txLink(r.transactionHash)}`,
        { parse_mode: "HTML", link_preview_options: { is_disabled: true } },
      );
    }
    return;
  }

  if (circle.status === S.Drawing) {
    if (blockNumber <= circle.drawBlock) return;
    const r = await write("finalizeDraw", [id]);
    if (!parseEventLogs({ abi: olusoPotAbi, logs: r.logs, eventName: "DrawFinalized" })[0]) return; // re-armed
    c.status = "active";
    st.drawTx = r.transactionHash;
    store.put(c);
    return; // the next tick announces it from chain state
  }

  if (circle.status === S.Active) {
    const r = Number(circle.round);
    if (st.paidOutRound !== undefined && r <= st.paidOutRound) return; // node hasn't caught up with our payout
    if (r !== st.round) {
      st.round = r;
      st.paid = [];
      st.reminded = false;
    }
    const deadline = Number(circle.startTime) + (r + 1) * Number(circle.roundDuration);
    if (!st.drawAnnounced || st.announcedRound !== r) {
      const order = await read<readonly Hex[]>("getOrder", [id]);
      if (!st.drawAnnounced) {
        await api.sendMessage(
          c.chatId,
          `🎉 <b>The order is drawn</b>${st.drawTx ? ` (${txLink(st.drawTx)})` : ""}:\n\n` +
            order.map((w, i) => `<code>${String(i + 1).padStart(2, "0")}</code> ${esc(nameOf(c, w))}`).join("\n") +
            `\n\nNobody picked this, not the head and not me. Anyone can check it on Celo.`,
          { parse_mode: "HTML", link_preview_options: { is_disabled: true } },
        );
        st.drawAnnounced = true;
        store.put(c);
      }
      if (c.status !== "active") c.status = "active";
      await announceRound(api, c, r, order[r], deadline);
      st.announcedRound = r;
      store.put(c);
    }
    for (const w of wallets) {
      if (st.paid.includes(w.toLowerCase())) continue;
      if (!(await read<boolean>("paid", [id, BigInt(r), w]))) continue;
      st.paid.push(w.toLowerCase());
      store.put(c);
      await api.sendMessage(c.chatId, `💚 ${esc(nameOf(c, w))} paid round ${r + 1} (${st.paid.length}/${n}).`, { parse_mode: "HTML" });
    }
    const now = Number((await retry(() => pc.getBlock({ blockNumber }))).timestamp);
    const allPaid = st.paid.length === n;
    const overdue = now > deadline + Number(circle.grace);

    if (!allPaid && !st.reminded && now > deadline - Number(circle.roundDuration) / 2) {
      st.reminded = true;
      store.put(c);
      const unpaid = wallets.filter((w) => !st.paid.includes(w.toLowerCase()));
      await api.sendMessage(
        c.chatId,
        `⏰ Reminder: ${unpaid.map((w) => mention(c, w)).join(", ")}, round ${r + 1} closes ${when(deadline)}. ` +
          `Pay late and you move to the back of the line.\n<code>${esc(appLink())}</code>`,
        { parse_mode: "HTML" },
      );
    }

    if (allPaid || overdue) {
      const rc = await write("payout", [id]);
      const moved = parseEventLogs({ abi: olusoPotAbi, logs: rc.logs, eventName: "MovedBack" });
      const paid = parseEventLogs({ abi: olusoPotAbi, logs: rc.logs, eventName: "PaidOut" })[0];
      const amount = paid.args.amount;
      const settled = parseEventLogs({ abi: olusoPotAbi, logs: rc.logs, eventName: "Settled" });
      const lines = [
        ...moved.map((m) => `↩️ ${esc(nameOf(c, m.args.member))} moved to the back (paid late or didn't pay).`),
        ...settled.map(
          (x) =>
            `↪️ ${esc(nameOf(c, x.args.member))} skipped round ${Number(x.args.round) + 1}, so ${money(x.args.amount)} of their pot went to ${esc(nameOf(c, x.args.to))}, who was short that round.`,
        ),
      ];
      await api.sendMessage(
        c.chatId,
        `💸 <b>${money(amount)} sent to ${mention(c, paid.args.recipient)}</b> for round ${r + 1}. ${txLink(rc.transactionHash)}` +
          (lines.length ? `\n\n${lines.join("\n")}` : ""),
        { parse_mode: "HTML", link_preview_options: { is_disabled: true } },
      );
      st.paidOutRound = r;
      st.round = r + 1;
      st.paid = [];
      st.reminded = false;
      if (r + 1 === n) {
        c.status = "done";
        store.put(c);
        await api.sendMessage(c.chatId, `🏁 <b>${esc(c.name)} is complete.</b> Everyone got their pot. Say "Oluso, start an ajo" to go again.`, {
          parse_mode: "HTML",
        });
        return;
      }
      store.put(c);
    }
  }
}

async function announceRound(api: Api, c: Circle, r: number, next: Hex, deadline: number) {
  await api.sendMessage(
    c.chatId,
    `🔔 <b>Round ${r + 1} of ${c.members.length}</b>: everyone pays <b>${money(units(c.amountNgn))}</b> by ${when(deadline)}.\n` +
      `This round's pot goes to ${mention(c, next)}.\n\nPay in MiniPay: <code>${esc(appLink())}</code>`,
    { parse_mode: "HTML" },
  );
}

export function potInfo() {
  return { network: NETWORK, chainId: chain.id, pot: POT, token: TOKEN, explorer };
}

/** Testnet only: give a newly linked wallet a little test CELO for gas, so testers skip the faucet. */
export async function dripTestGas(to: Hex) {
  if (NETWORK !== "testnet" || !c0) return false;
  const bal = await c0.publicClient.getBalance({ address: to });
  if (bal >= 30_000_000_000_000_000n) return false; // already has 0.03+
  const hash = await c0.wallet.sendTransaction({ to, value: 50_000_000_000_000_000n, chain, account: c0.account } as never);
  await c0.publicClient.waitForTransactionReceipt({ hash: hash as Hex });
  return true;
}
