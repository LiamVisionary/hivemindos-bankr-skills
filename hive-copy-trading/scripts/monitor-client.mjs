#!/usr/bin/env node

import { chmod, readFile, rename, writeFile } from "node:fs/promises";

const BASE_URL = "https://hivemindos-copy-trading-gateway.hivemindos.workers.dev";
const STATE_PATH = process.env.HIVEMIND_COPY_TRADING_STATE_PATH || ".hive-copy-trading-monitors.json";
const RISK_ACK = "I understand copy trading can lose money";
// The agreements, word for word, as hivemind-os src/shared/hive/core/copy-trading-terms.ts holds them (this script
// ships alone and cannot import it; hivemind-os scripts/test-bankr-copy-trading-skill.mjs fails when they drift).
// A monitor going live confirms the terms it started on.
const PROFIT_SHARE_FEE_ACK = "I authorize HivemindOS to charge $1 after this copy's first verified live sale for the next 30 days, then $1 every 30 days while it runs live, and up to 10% of each new realized profit on verified live copied trades";
const TRADE_FEE_ACK = "I authorize HivemindOS to charge $1 after this copy's first verified live sale for the next 30 days, then $1 every 30 days while it runs live, 0.45% of each verified live copied trade, and up to 10% of each new realized profit on verified live copied trades";
const VOLUME_FEE_ACK = "I authorize HivemindOS to charge $1 after this copy's first verified live sale for the next 30 days, then $1 every 30 days while it runs live, and the uncapped 0.5% fee on each verified live copied trade";
const TRADE_FEE_POLICY = "2026-10-21-bankr-profit-share-trade-fee-v5";
const PROFIT_SHARE_POLICY = "2026-10-04-bankr-profit-share-v4";

const [command = "help", ...rawArgs] = process.argv.slice(2);
const args = parseArgs(rawArgs);

try {
  if (command === "pricing") {
    print(await request("/v1/pricing"));
  } else if (command === "start") {
    throw new Error("New copies trade from a HivemindOS wallet. Start one at https://hivemindos.app/copytrader or in the HivemindOS app. Monitors already running on a Bankr wallet keep running and are managed here.");
  } else if (["status", "pause", "resume", "paper", "live", "publish", "unpublish", "cancel"].includes(command)) {
    await manageMonitor(command, args);
  } else {
    print({
      usage: [
        "monitor-client.mjs pricing",
        "monitor-client.mjs status [--id ctmon_...]",
        "monitor-client.mjs publish|unpublish [--id ctmon_...]",
        "monitor-client.mjs pause|resume|paper|cancel [--id ctmon_...]",
        "monitor-client.mjs live [--id ctmon_...] --confirm-risk --confirm-fee",
      ],
    });
  }
} catch (error) {
  process.stderr.write(`${safeMessage(error)}\n`);
  process.exitCode = 1;
}

async function manageMonitor(commandName, options) {
  const state = await readState();
  const monitor = selectMonitor(state, options.id);
  if (commandName === "status") {
    print(await authorizedRequest(monitor, "GET"));
    return;
  }
  if (commandName === "publish") {
    const publication = await authorizedRequest(monitor, "POST", undefined, "/performance-share");
    print({
      ok: true,
      publicUrl: publication.publicUrl,
      schemaVersion: publication.schemaVersion,
      rotated: publication.rotated === true,
      note: "Share this read-only capability URL with the Bankr app. The monitor access token was not exposed.",
    });
    return;
  }
  if (commandName === "unpublish") {
    const revocation = await authorizedRequest(monitor, "DELETE", undefined, "/performance-share");
    print({ ok: true, revoked: revocation.revoked === true, revokedAt: revocation.revokedAt });
    return;
  }
  if (commandName === "cancel") {
    await authorizedRequest(monitor, "DELETE");
    delete state.monitors[monitor.id];
    await writeState(state);
    print({ ok: true, canceled: monitor.id, credentialErased: true });
    return;
  }
  let patch;
  if (commandName === "pause" || commandName === "resume") {
    patch = { status: commandName === "pause" ? "paused" : "active" };
  } else if (commandName === "paper") {
    patch = { mode: "paper" };
  } else {
    if (options["confirm-risk"] !== true || options["confirm-fee"] !== true) {
      throw new Error("Live mode requires both --confirm-risk and --confirm-fee after showing current pricing to the user.");
    }
    const pricing = await request("/v1/pricing");
    if (pricing.ok !== true) throw new Error("Current hosted pricing is unavailable; live mode was not enabled.");
    const current = await authorizedRequest(monitor, "GET");
    patch = { mode: "live", riskAcknowledgement: RISK_ACK, feeAcknowledgement: monitorAgreement(current) };
  }
  print(await authorizedRequest(monitor, "PATCH", patch));
}

/** The agreement for the terms a monitor started on, from the fee version its billing carries (the shared
 *  copyTermsKindOfBilling rule: no version reads as the profit share alone, an unknown one as the 0.5%). */
function monitorAgreement(current) {
  const subscription = current && typeof current === "object" && current.subscription && typeof current.subscription === "object" ? current.subscription : current;
  const version = subscription && subscription.billing && typeof subscription.billing.feePolicyVersion === "string" ? subscription.billing.feePolicyVersion : "";
  if (version === TRADE_FEE_POLICY) return TRADE_FEE_ACK;
  if (!version || version === PROFIT_SHARE_POLICY) return PROFIT_SHARE_FEE_ACK;
  return VOLUME_FEE_ACK;
}

async function authorizedRequest(monitor, method, body, suffix = "") {
  return request(`${new URL(monitor.manageUrl).pathname}${suffix}`, {
    method,
    token: monitor.accessToken,
    ...(body ? { body } : {}),
  });
}

async function request(path, options = {}) {
  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method || "GET",
    headers: {
      accept: "application/json",
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
    signal: AbortSignal.timeout(90_000),
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(typeof payload.error === "string" ? payload.error : `Hosted service returned HTTP ${response.status}.`);
  return payload;
}

async function readState() {
  try {
    const parsed = JSON.parse(await readFile(STATE_PATH, "utf8"));
    return {
      schemaVersion: 1,
      monitors: object(parsed.monitors),
      pending: object(parsed.pending),
    };
  } catch (error) {
    if (error?.code === "ENOENT") return { schemaVersion: 1, monitors: {}, pending: {} };
    throw new Error("The private monitor state file is unreadable or invalid.");
  }
}

async function writeState(state) {
  const temporary = `${STATE_PATH}.tmp`;
  await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, { mode: 0o600 });
  await chmod(temporary, 0o600);
  await rename(temporary, STATE_PATH);
  await chmod(STATE_PATH, 0o600);
}

function selectMonitor(state, requestedId) {
  const id = string(requestedId);
  if (id && state.monitors[id]) return state.monitors[id];
  const monitors = Object.values(state.monitors);
  if (monitors.length === 1) return monitors[0];
  if (!monitors.length) throw new Error("No private HivemindOS copy-trading monitor is stored.");
  throw new Error("More than one monitor is stored; pass --id ctmon_....");
}

function parseArgs(values) {
  const parsed = {};
  for (let index = 0; index < values.length; index += 1) {
    const value = values[index];
    if (!value.startsWith("--")) throw new Error(`Unexpected argument: ${value}`);
    const name = value.slice(2);
    if (["confirm-risk", "confirm-fee"].includes(name)) parsed[name] = true;
    else parsed[name] = values[++index];
  }
  return parsed;
}

function object(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}

function string(value) {
  return typeof value === "string" ? value.trim() : "";
}

function print(value) {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function safeMessage(error) {
  return (error instanceof Error ? error.message : "Copy-trading command failed.")
    .replace(/bk_usr_[A-Za-z0-9_-]+/g, "[redacted Bankr key]")
    .replace(/ctaccess_[A-Za-z0-9_-]+/g, "[redacted access token]")
    .replace(/ctshare_[A-Za-z0-9_-]+/g, "[redacted performance link]");
}
