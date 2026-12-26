---
name: hive-copy-trading
description: Watch, fund, change, publish verified performance of, pause, or cancel always-on HivemindOS Base copy trading that already runs on a user-owned Bankr wallet, and send a new copy to where it starts, on a HivemindOS wallet.
tags: [trading, copy-trading, bankr, base, automation]
version: 10
visibility: public
metadata:
  clawdbot:
    emoji: "🐝"
    homepage: "https://github.com/LiamVisionary/hivemindos-bankr-skills/tree/main/hive-copy-trading"
    requires:
      bins: [bankr]
---

# HivemindOS Bankr Copy Trading

**A new copy does not start here.** Since 2026-12-26 a new copy trades from a wallet HivemindOS makes for it, and `POST /v1/monitors` refuses a Bankr wallet with 409. Send the user to https://hivemindos.app/copytrader or to Copy trading in the HivemindOS app. Every copy that already runs on a Bankr wallet keeps running and selling there, on its own terms, and this skill manages those.

The hosted HivemindOS monitor watches one Base wallet and executes bounded same-chain swaps through Bankr's direct Wallet API. Bankr holds the user's wallet and non-exportable signing key. HivemindOS receives only a dedicated restricted Bankr API credential over HTTPS, verifies its wallet and signing capability, encrypts it at rest, never returns it, and erases it when the monitor is canceled.

There is no card subscription or x402 payer step. Paper is free. A Live monitor pays $1 Base USDC for each 30 days, and nothing up front: the first $1 comes out of its first verified sale, and Bankr sends it from the execution wallet. The $1 pays for watching the trader; it is not fee credit. A monitor started on the user's own Bankr wallet since 2026-10-04 is on the profit share alone (fee policy `2026-10-04-bankr-profit-share-v4`): a trade pays nothing on its size, and when a verified live sale locks in profit, the monitor pays up to 10% of the new realized profit (it starts at 10% and the account saves +2% at $1,000 of copied volume in 30 days, +4% at $10,000, plus staker savings of +1% to +3% for HIVE staked; never below 5%), only above the monitor's own best result so far, so a losing sale or a recovery to an earlier high pays no profit share. The pricing response also names 0.45% of each trade (`feePercent`, fee policy `2026-10-21-bankr-profit-share-trade-fee-v5`) and a swap route: those are for a copy on a HivemindOS Copy wallet, which is what a new copy gets. Do not quote them for a Bankr wallet. The minimum executed copy is $5. Paper, skipped, and failed trades cost $0. A monitor keeps the rates it started on: one started before 2026-10-04 pays an uncapped 0.5% of each verified copied trade instead of the profit share. Read the hosted pricing response for the $1, the profit share and its scale, and a running monitor's own `billing` for what it pays; the server policy is authoritative.

## Install inside Bankr

Bankr can install this directory directly from GitHub. Ask Bankr:

```text
install the hive-copy-trading skill from https://github.com/LiamVisionary/hivemindos-bankr-skills/tree/main/hive-copy-trading
```

[scripts/monitor-client.mjs](scripts/monitor-client.mjs) runs inside `execute_cli`, keeps monitor access tokens in a private mode-600 state file, and never prints them. It needs no Bankr key. The hosted Durable Object remains always on after the Bankr chat or app closes.

## Non-negotiable safety rules

- Never describe observed, paper, backtested, or simulated returns as proof that this is profitable. The service has no performance guarantee.
- Never ask for a Bankr key to start a copy, and never try to start one here. Before a monitor goes Live, show the current server policy and obtain both exact acknowledgements: `I understand copy trading can lose money` and `I authorize HivemindOS to charge $1 after this copy's first verified live sale for the next 30 days, then $1 every 30 days while it runs live, and up to 10% of each new realized profit on verified live copied trades`. Switching to Paper needs neither, because nothing is ever charged there. A monitor on older terms confirms the terms it started on instead: `scripts/monitor-client.mjs live` reads the monitor's `billing.feePolicyVersion` and sends that agreement.
- Read `GET https://hivemindos-copy-trading-gateway.hivemindos.workers.dev/v1/pricing` immediately before quoting fees or requesting live consent. Never accept client-supplied pricing, fee recipient, payer, network, or expiry fields.
- Never print, summarize, log, or place a Bankr API key or monitor `accessToken` in chat. Nothing here asks for a Bankr key.
- Treat the public performance URL as a revocable read-only capability. Give Bankr apps that URL, never the management bearer. Rotating the link revokes the previous URL; cancellation revokes it automatically.
- A running monitor's Bankr key must keep Wallet API on, read-only off, and the pricing response's official Base fee recipient as an allowed EVM transfer recipient, or its sales and fees stop. Tell the owner before they change or revoke it.
- Never claim a managed event executed because Bankr accepted a request. Require the hosted `executed` result after independent Base verification. Require `fee.status = collected` before saying the service fee settled.
- The $1, a copied swap, and its fee are separate transactions. If execution, payment submission, or verification becomes uncertain, report that the monitor paused. Never retry an ambiguous submission.
- Do not broaden a copy signal into a transfer, approval, bridge, arbitrary transaction, or larger trade. Respect the smaller of scale, per-trade cap, daily reserved cap, and slippage limit.

## Route the request

- A new copy, or what a running one costs and holds: read [references/setup-and-subscribe.md](references/setup-and-subscribe.md) completely.
- Status, public performance publication, Bankr app integration, pause, resume, risk changes, cancellation, fee receipts, or API troubleshooting: read [references/api.md](references/api.md).
- Legacy self-hosted webhook changes only: use [scripts/webhook-handler.ts](scripts/webhook-handler.ts) as source, then run `node scripts/build-webhook-handler.mjs`. Managed Bankr monitors do not need this webhook.

## Expected operating model

A Cloudflare Durable Object establishes a cursor, monitors new Base swaps, and calls Bankr quote-then-swap only for eligible live events. It deliberately does not copy history. A copy with "copy sells" on sells when the source wallet sells. If the trader moves all of a coin to another wallet without selling it, the copy sells its own too. Only a plain wallet counts (an address with no contract code, or a wallet that carries only an EIP-7702 delegation); a coin sent into a contract, such as a vault, a stake or a bridge, is not a sale, and neither is part of a balance. A sale made this way is an ordinary copied sale; its event carries a `note` that says why, and `activity.latestOutcome.reason` repeats it. Report that note as written, and never describe such a sale as the trader selling. When a $1 falls due, a Live monitor goes on buying for 24 hours; if it is still not paid it buys nothing, and it always sells. Live execution remains bounded by HivemindOS risk policy and the Bankr key's own limits.

An owner may publish a separate revocable performance URL. That feed is authoritative only for this monitor's independently verified copied executions, usage payments, and fees. It excludes unrelated wallet transfers, uses weighted-average cost basis, and returns unavailable PnL fields instead of inventing starting inventory or prices. Never rebuild copy-trading PnL from the Bankr wallet's raw transfer history.

Interpret status precisely:

- `paper`: simulated event; no swap and no fee.
- `executing`: the event was claimed before Bankr was called; it is not retried automatically.
- `verifying`: Bankr returned a swap hash and HivemindOS is independently verifying it on Base.
- `billing.monitoring.state`: `free` is a Paper monitor; `free-until-first-sale` is Live with nothing sold and nothing owed; `paid` means the 30 days run to `paidUntil`; `due` means the $1 is due and buys go on until `buysUntil`; `overdue` means the $1 is due and the monitor no longer buys, but still sells.
- usage `pending`, `charging`, or `verifying`: the $1 of a Live monitor is due and not verified yet. The monitor keeps running.
- usage `collected`: the $1 is independently verified and its 30 days are running. It pays for watching the trader and is not fee credit.
- `executed`: the copied Base swap is verified; the fee it owes can now be submitted: on a sale, any profit share (a monitor started before 2026-10-04 owes its 0.5% fee instead). A Live monitor's first sale also makes its first $1 due.
- fee `included`: nothing more is owed for this trade. It was a buy, or the sale locked in no new profit above the monitor's best result so far. On a usage period paid under the July 2026 credited terms, the fee was fully covered by that period's credit.
- fee `pending`, `charging`, or `verifying`: a profit-share or fee settlement is still in progress.
- fee `collected`: the exact Base USDC amount, Bankr sender, and official recipient were independently verified.
- fee `uncertain` or `verification_failed`: the monitor is paused and must not place another copied trade.

An event, a successful copied trade, a collected fee, and profitability are four different claims. Never collapse them.
