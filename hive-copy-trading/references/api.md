# Hosted API and operating rules

Base URL: `https://hivemindos-copy-trading-gateway.hivemindos.workers.dev`

## Public setup routes

- `GET /health` — monitoring, live-mode, managed Bankr execution, partner provisioning, fee-recipient configuration, and kill-switch status.
- `GET /v1/pricing` — authoritative policy: the $1 for each 30 days and when the first is charged (`usageMinimumFrom: first-verified-sale`), what Paper costs (`paperUsageMinimumUsd: 0`), how long a monitor buys once a $1 is due (`buyGraceHours`), how many Paper monitors one owner may run (`maximumPaperCopies`), the profit-share rate and its scale (`profitSharePercent`, `profitShareMinimumPercent`, `profitShareScale`), cost coverage, and no-profit-guarantee statement. Its `feePercent` (0.45% of each trade) is for a copy on a HivemindOS Copy wallet. A monitor on the user's own Bankr wallet pays no percentage of trade size; its own `billing` says `feePercent: 0`.
- `POST /v1/bankr/verify` — checks the dedicated `bk_usr` key with `/wallet/me`, a non-broadcast `personal_sign`, and `/wallet/portfolio`; it returns EVM identity and Base USDC balance, never the key.
- `POST /v1/monitors` — starts a copy on a HivemindOS wallet. A `bankrConnection` is refused since 2026-12-26; only a start accepted before then still finishes when it is repeated. This is ordinary HTTPS, not a paid x402 route.

LLM-only and read-only keys fail because managed execution requires restricted Wallet API signing access.

## Authenticated monitor management

Use the returned `manageUrl` with `Authorization: Bearer <accessToken>`.

- `GET <manageUrl>` — monitor, current usage period (with any credit left from a period paid under the earlier credited policy), conservative UTC-day reservations, and 20 recent event/fee outcomes.
- `PATCH <manageUrl>` — active/paused status, optional paper/live mode, or bounded risk settings.
- `DELETE <manageUrl>` — stop monitoring and erase the hosted Bankr credential. Owners of existing keys should also revoke them in Bankr as defense in depth.

### Publish verified performance

`POST <manageUrl>/performance-share` creates a new read-only public capability URL. Creating another link rotates and immediately revokes the previous one. The response contains `publicUrl`, `schemaVersion`, `createdAt`, and `rotated`; it never returns the monitor bearer.

`DELETE <manageUrl>/performance-share` revokes the active link. Canceling the monitor revokes it automatically. Status exposes only `performanceShare.enabled`, `createdAt`, and `revokedAt`, never the link token.

From the packaged helper:

```bash
node scripts/monitor-client.mjs publish --id ctmon_...
node scripts/monitor-client.mjs unpublish --id ctmon_...
```

The helper reads the private mode-600 monitor state and prints only the newly issued public URL. Do not pass the management bearer to a Bankr app.

### Bankr app contract

A Bankr app should fetch the issued `publicUrl` from its server-side or scheduled script and render the returned feed. Do not scan the Bankr wallet or calculate copy-trading PnL from raw transfers.

- Require `authority: server-verified-copy-execution-ledger` and schema `2026-07-17`.
- Show `summary.verifiedCopiedTrades`, verified notional, fee credit, excess fees, usage minimums, realized/unrealized/gross/net PnL, and `openPositions` from the feed.
- Respect `summary.accounting.complete` and `summary.accounting.reasons`. Render `null` PnL as unavailable; never coerce it to zero.
- Link only the source, execution, and fee transaction hashes supplied by the feed.
- Label the result as copy-execution performance, not whole-wallet PnL. Preserve `performanceGuarantee: false`.
- Treat HTTP 404 as a rotated/revoked link and ask the owner for a new one. Do not ask for the monitor bearer.

Public read shape:

```text
GET /v1/public/monitors/<targetWallet>/<monitorId>/performance/<ctshare_token>
```

The response is `Cache-Control: no-store`. It contains no Bankr key, monitor access token, encrypted credential, or arbitrary wallet-transfer ledger.

### Opt-in copytrading leaderboard

`GET /v1/leaderboard` returns public rankings built only from published monitors and the same server-verified copy-execution ledger. A row exposes the copied target's short label, Basic or Agent strategy, verified net result after fees, verified trade count, copied volume, and an optional Bankr-verified X handle. It never exposes the execution wallet, Bankr key, management bearer, or whole-wallet transfers.

Rank only entries where `accountingComplete` and `ranked` are true. A monitor with zero verified copied trades, incomplete accounting, or unavailable net result remains unranked and should render as collecting data. Preserve `performanceGuarantee: false` and never describe rank as a forecast or promised return.

The authenticated Bankr dashboard joins or leaves one owned active copy with:

```text
POST|DELETE /v1/dashboard/monitors/<targetWallet>/<monitorId>/leaderboard
X-Hivemind-Bankr-Management-Key: <managementKey>
```

Publishing is opt-in per copy. `POST|DELETE /v1/dashboard/leaderboard/x` links or hides the owner's Bankr-verified X identity. An approved public Bankr Agent Profile may link automatically; other connected X identities require the explicit `POST`. A `DELETE` stores an unlink preference that suppresses future automatic linking. The public leaderboard uses `Cache-Control: no-store` so publication and identity removal are not delayed by an intermediary cache.

### Agent learning dashboard contract

Authenticated owner-dashboard responses for Agent strategies include `learning`. The Bankr app should show the sanitized `private` and `global` counts, 50-outcome batch progress, and the supplied privacy statement. Basic strategies return no learning block.

The policy observes a priced Agent decision at a fixed 24-hour horizon and compares it with the unchosen copy-or-skip alternative. Only completed prior batches may influence a new decision. Private influence requires at least five matching observations; global influence requires at least fifteen. Learned evidence may turn a soft copy into a skip, but it cannot override a deterministic safety skip.

Private outcomes remain owner-scoped. Global outcomes contain no owner, execution wallet, target wallet, transaction, token address, symbol, or other raw trade identity, and only consistent paper outcomes are eligible. Historical HivemindOS findings are imported through a separate operator-only route; do not expose that route or its secret in an end-user app.

Stop with `{"status":"paused"}` or, to keep selling with the trader, with exactly `{"status":"paused","copySells":true}`. Resume with `{"status":"active"}`. Change risk settings with a supported subset of `maxTradeUsd`, `maxDailyUsd`, `scalePercent`, and `maxSlippageBps`.

The two stops are different, so tell the user which one you send:

- `{"status":"paused"}` buys nothing and sells nothing. What the monitor holds stays in the wallet until the owner sells or resumes.
- `{"status":"paused","copySells":true}`, these two fields and no third, buys nothing and still sells when the trader sells a coin the monitor holds. It never switches copy sells on: when they are off, it is the first stop. The answer's `sellsWhilePaused` says whether the monitor still sells.

Either way take-profit and stop-loss wait until the owner resumes, and a paused monitor is not charged a new $1. Nothing the trader bought while the monitor was stopped is bought later.

New monitors use `bankr-usage-minimum`. Already-consented `bankr-per-trade` monitors retain their original fee floor, cap, and paper gate; do not silently replace their commercial terms. Existing legacy prepaid monitors remain prepaid through their original expiry.

## Usage, execution, and fee state machines

1. A new monitor runs at once. A Paper monitor never owes a $1. After a Live monitor's first verified sale, and again when its 30 days end while it is active, the Worker claims the $1 as `charging` before calling Bankr `/wallet/transfer`.
2. It checks the exact Base USDC balance before submission. With too little it charges nothing and tries again later. The monitor buys for 24 hours after the $1 falls due (`billing.monitoring.buysUntil`), then buys nothing until it is paid. Sales never stop.
3. A returned hash becomes usage `verifying`. Blockscout must independently match success, Base USDC, exact amount, Bankr sender, and official recipient before usage becomes `collected` and the 30 days count as paid.
4. For a copied trade, the Worker writes `executing` before calling Bankr. It never automatically retries an ambiguous swap submission.
5. It quotes with `/wallet/swap-quote`, enforces USD and slippage ceilings, then calls `/wallet/swap`.
6. A returned swap hash becomes `verifying`. Blockscout must prove the matching swap from the Bankr wallet within the server limit before `executed`.
7. For a monitor on a Bankr wallet, the server charges nothing on a buy, and on a sale works out the share of new realized profit above the monitor's best result so far, at the monitor's current rate (10% at most, never below 5%). If nothing is owed, fee `included` is final and nothing is transferred. Legacy terms only: a monitor started before 2026-10-04 instead pays an uncapped 0.5% of verified actual notional, and a usage period paid under the July 2026 credited terms still holds usage credit; the server reserves that credit atomically, and if it covers the fee, fee `included` is final and no second transfer is made.
8. Only an amount still owed enters fee `charging`, then Bankr `/wallet/transfer`. The returned hash becomes fee `verifying`; exact on-chain verification is required before `collected` and revenue recognition.
9. Unknown fee-payment outcomes become fee `uncertain`; on-chain mismatches become `verification_failed`. Either pauses the monitor and is never automatically retried. At most one live execution or unsettled fee may exist per monitor.

A copied sale usually follows the source wallet's own sale. It also follows the source wallet moving its whole balance of a coin to another plain wallet (no contract code, or only an EIP-7702 delegation) in a transaction that brings it nothing back: the copy cannot follow the coin there, so a copy that holds the coin sells its own at the market, through the same steps 4 to 9. The event's `note` then reads "The trader moved all of this coin to another wallet without selling it, so the copy sold its own." and `activity.latestOutcome.reason` carries the same sentence. Part of a balance moved, a coin sent into a contract, and a copy with sells turned off produce no sale.

A copied sale can also stand in for a swap. A monitor with a minimum market liquidity does not buy a coin whose market is under it: the market is DexScreener's figure for the coin's deepest pair and, when DexScreener has none, the pool the source wallet bought through, read on Base. When the source wallet swaps a coin the copy holds for a coin under that minimum, the copy sells the old coin for USDC instead of taking the new one, through the same steps 4 to 9, sized as the swap was. The event's `note` and `activity.latestOutcome.reason` then read "The trader swapped this coin for one below the copy's minimum market liquidity, so the copy sold it for USDC instead." A swap into a coin over the minimum, or into one whose market could not be measured, is copied as a swap.

An Agent monitor does the same when its gate blocks the coin the source wallet swapped into: a monitor that holds the old coin sells it for USDC instead of skipping the swap, and the event's `note` and `activity.latestOutcome.reason` read "The trader swapped this coin for one the Agent blocked, so the copy sold it for USDC instead." A monitor that holds none of the old coin skips the swap, as it skips any blocked buy.

A copy sells the old coin for USDC in seven more cases where it cannot or may not buy the new one. `note` and `activity.latestOutcome.reason` then read one of these, word for word:

- The new coin is on the owner's excluded list: "The trader swapped into a token you excluded, so the copy sold the old coin for USDC instead."
- The copy holds as many coins as its owner allows: "This copy already holds as many coins as you allow, so it sold the old coin for USDC instead."
- The copy holds as much of the new coin as its owner allows in one coin: "This copy already holds as much of the new coin as you allow, so it sold the old coin for USDC instead."
- The $1 is overdue: "This copy cannot buy until its $1 is paid, so it sold the old coin for USDC instead."
- The owner stopped the copy and it still sells with the trader, whether the swap came before the stop or after it: "This copy was stopped, so it sold the old coin for USDC instead of swapping it."
- No market would sell the copy the new coin: "The new coin could not be bought, so the copy sold the old coin for USDC instead."
- The swap was read after the time a buy has: "It was too late to buy the new coin, so the copy sold the old coin for USDC instead."

The daily limit never does this: it caps new money, and a swap spends none. `note` is null for every other trade.

A sale the trader made is not dropped for being late: it is tried until it goes through, while a buy that is too late is skipped. The monitor's own `maxSlippageBps` holds for every trade.

An Agent monitor skips the buys that fail its checks. It does not block a coin with $20,000 or more in its pool.

Failed, skipped, and unverified trades have no percentage fee. The $1 is the price of watching the trader for 30 days, and a Live monitor that has not sold anything has not paid one. A payment is not collected merely because Bankr accepted the transfer request.

## Failure handling

- 400: invalid input, missing exact consent, or client-owned commercial fields.
- 401: wrong or missing bearer/key; never retry with guessed credentials.
- 402: not returned to a new monitor. It may start with no money in the wallet.
- 409: replay, invalid state transition, or stale consent. With `code: copy_bankr_wallet_closed`: a new copy was asked for on a Bankr wallet. Show the sentence and send the user to https://hivemindos.app/copytrader.
- 410: expired signal; never execute it manually.
- 429 with `code: copy_paper_limit`: the owner already runs as many Paper monitors as `maximumPaperCopies` allows. Show the sentence as written.
- 424: hosted encryption, fee recipient, or optional partner provisioning is incomplete.
- 503 with `comingSoon`: product or live mode is disabled.

The legacy `POST /v1/subscriptions/recover` route exists only for already-settled historical x402 activations. If such a recovery is present, use the encrypted stored token and never pay again. New monitors never create an x402 recovery payment token.
