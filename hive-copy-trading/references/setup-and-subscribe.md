# New copies, and what a running one costs

## New copies start on a HivemindOS wallet

A new copy trades from its own wallet, which HivemindOS makes for the signed-in account. Send the user to https://hivemindos.app/copytrader, or to **Copy trading** in the HivemindOS app, and say what they need: a HivemindOS account, and Base USDC in the new wallet before a Live copy can trade. The app makes the wallet for a one-time price from the account's credits and shows that price first. Paper needs no money in the wallet.

`POST /v1/monitors` with a `bankrConnection` answers 409 with `code: copy_bankr_wallet_closed`, for a pasted key and for a wallet made at Bankr alike. Show its sentence as written. Do not ask for a Bankr key, do not create a Bankr wallet for a copy, and do not retry.

Copies already running on a Bankr wallet are not affected: they watch, buy, sell and pay as before, and are managed as below. To move one, start the new copy first, then stop or cancel the old one when the user says so; canceling erases the hosted Bankr key, and coins the copy still holds stay in the Bankr wallet, so ask whether to sell them first.

## Read hosted availability and commercial policy

```bash
curl -fsS https://hivemindos-copy-trading-gateway.hivemindos.workers.dev/health
curl -fsS https://hivemindos-copy-trading-gateway.hivemindos.workers.dev/v1/pricing
```

Stop if health is not configured or pricing does not report `pricingAuthority: server` and `clientOverridesAccepted: false`. Record the exact policy version, usage minimum, when it is first charged (`usageMinimumFrom`), what Paper costs (`paperUsageMinimumUsd`), period, profit share, cap status, minimum copied trade, Base network, USDC asset, and official recipient. Do not reconstruct them from this file.

Paper is free: up to 6 Paper monitors at a time for one owner (`maximumPaperCopies`). A Live monitor on the user's own Bankr wallet (fee policy `2026-10-04-bankr-profit-share-v4`) pays $1 for each rolling 30 days, the first out of its first verified sale, and up to 10% of each new realized profit. Nothing is paid up front, and a trade pays nothing on its size. The $1 is not fee credit: it pays for watching the trader. The 0.45% of each trade in the pricing response (`feePercent`) is for a copy on a HivemindOS Copy wallet; do not quote it here. When a verified live sale locks in profit above the monitor's best result so far, a share of that new profit is owed: it starts at 10%, and the account saves +2% once it has copied $1,000 in 30 days and +4% from $10,000, plus staker savings of +1% at Honeybee, +2% at Bumblebee and +3% from Mason Bee; the lowest rate is 5%. Describe these to users as savings, not reductions. At 10%, a monitor that has realized $50 of profit owes $5 in all, and owes nothing more until it passes $50. Read the current scale from `GET /v1/pricing`. Losing sales pay no profit share, and failed and skipped trades cost $0. A monitor keeps the rates it started on: one started before 2026-10-04 pays an uncapped 0.5% of each verified copied trade. There is no card subscription, x402 payment, or separate payer wallet; the Bankr execution wallet pays directly.

## Keep a running Bankr wallet able to trade

- Its dedicated key must stay valid at Bankr, with Wallet API on, read-only off, spend limits above the copy's own, and the pricing response's official fee recipient as an allowed EVM transfer recipient. Bankr returns swap output to the execution wallet; the allowlist only lets the Base USDC usage and fee transfers through.
- Fund the wallet with the Base USDC the copies may spend. Bankr sponsors Base gas, so no ETH is needed.
- Bankr embedded wallet keys are non-exportable; never request or promise a recovery phrase.

## Check a running monitor

Capture the response privately. Store `accessToken` in encrypted owner-private storage with file mode `600`; never put it in chat or source. Retain `monitorId`, `manageUrl`, target, Bankr wallet, and published billing object. The Bankr API key is encrypted by the hosted Worker and is not returned.

GET `manageUrl` with `Authorization: Bearer <accessToken>`. The new monitor starts `active` and reports `billingModel: bankr-usage-minimum`. `usagePeriod` is null until the first sale, and `billing.monitoring.state` says where the $1 stands: `free` on Paper, `free-until-first-sale` on a Live monitor that has not sold. After its first verified sale HivemindOS claims the charge, Bankr submits exactly $1 Base USDC, and Blockscout must independently match the token, amount, sender, recipient, and successful transaction before `usagePeriod.status: collected`. While a $1 is due the monitor goes on buying for 24 hours, to `billing.monitoring.buysUntil`. After that it buys nothing until the $1 is paid, and it always sells.

The first target scan establishes a cursor and never copies older trades. A live event under $5 after scale and caps is skipped. A verified buy pays no fee, a verified sale pays the profit share it owes, if any, and `amountUsd` is what Bankr sends (a monitor started before 2026-10-04 pays 0.5% of actual copied notional on each trade instead). `usageCreditAppliedUsd` is non-zero only in a period paid under the earlier credited policy, where remaining credit was used first and `amountUsd` shows only the excess.

Paper is free and is not a prerequisite for live execution. It shows how a trader's trades would be copied. Copy-trading results are not proof of future profitability.

A paused monitor is not charged a new $1. Resuming one whose paid 30 days are over makes the next $1 due, and it buys for 24 hours while that is paid. If the wallet has too little Base USDC for a $1 that is due, fund it: the hosted service tries again by itself. Never retry an `uncertain` payment or execution outcome.
