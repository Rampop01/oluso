#!/bin/zsh
# Loops submission for Oluso. Run without arguments to preview the draft; pass --confirm to submit.
# Set VIDEO_URL first, e.g.  VIDEO_URL=https://youtu.be/xxxx ./docs/submit.sh
cd "$(dirname "$0")/.."
extra=(--answer "Follow @Celo and @CeloDevs on X=${FOLLOW:-Yes}")
[[ -n "$VIDEO_URL" ]] && extra+=(--videoUrl "$VIDEO_URL")
loops project create --event agents-open-for-business \
 --name "Oluso" \
 --tagline "Run by an agent. Guarded by the chain. An AI agent that runs your ajo in Telegram, with the pot in a contract nobody can drain." \
 --description "Oluso is an AI agent that runs an ajo (a Nigerian rotating savings group) inside a Telegram group. Members pay and get paid with MiniPay, and the pot sits in OlusoPot, a contract with no owner and no withdraw function.

Today an ajo runs on trust in one collector: collectors run away with the pot, the head's friends get paid first, and 'I don pay' arguments never end. With Oluso, a group says 'Oluso, start an ajo, 3k every day'. The agent sets it up, links each member's MiniPay wallet with one signature, and creates the circle onchain. It locks the payout order to a future Celo block hash so nobody can pick it, calls each round, reminds unpaid members, and pays the pot out on time. Late payers drop to the back, and a member who skips a round settles anyone left short out of their own payout. Every contribution and payout is a tagged Celo transaction, and the agent posts the link in the chat.

Live on Celo mainnet: OlusoPot 0x1f03efbfe3e2508dec72506039850084f9b1600c, agent wallet 0x7A327020a177A2C60c65B4DD4b3E4EE687112346, ERC-8004 agent 10326. Mainnet pots hold USD₮, which members already have in MiniPay. A cNGN pot with a Textile FX USD₮→cNGN swap in the Pay button is designed and is the next step. Built with Next.js (MiniPay mini app), grammY + viem (agent) and Foundry (contract: 15 tests, including fuzzing)." \
 --repoUrl "https://github.com/Rampop01/oluso" \
 --demoUrl "https://placidly-flagpole-quarterly.ngrok-free.dev" \
 --logo docs/media/logo.png --screenshot docs/media/landing.png --screenshot docs/media/minipay.png \
 --answer "Agent wallet=0x7A327020a177A2C60c65B4DD4b3E4EE687112346" \
 --answer "Team contacts=Rahmat Omowumi Popoola · Telegram @Rampop01 · X @omowumiRahmat" \
 --answer "Region=Nigeria" \
 --answer "Payout wallet on Celo=0xEbE610f176ad8d109797304F09A54e9e82E30642" \
 --answer "ERC-8004 agent ID=10326" \
 --answer "Attribution tag=celo_7a9b8f9f6442" \
 --answer "Named user=Rahmat's own ajo group in Telegram (Rahmat and Queenode, with friends joining). Oluso does the collector's job: it sets up the ajo, links MiniPay wallets, draws a fair order, collects, reminds and pays out, so nobody has to hold the money or chase payments. Users and volume come from this friends-and-family group on Celo mainnet, with each member paying from their own MiniPay." \
 --answer "Stablecoin Corridors track details=Members pay from their own MiniPay wallets in USD₮ into OlusoPot 0x1f03efbfe3e2508dec72506039850084f9b1600c on Celo mainnet; the agent pays out from the pot. Corridor: the naira amount agreed in chat is converted to USD₮. Textile FX USD₮→cNGN swap: designed (RFQ v2, takerProof), not yet live, so there are no Textile hashes yet." \
 --answer "Founder and/or Project Handles on X=https://x.com/omowumiRahmat" \
 "${extra[@]}" \
 "$@"
