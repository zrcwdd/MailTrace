/**
 * Phase 1 test script — runs each DNS check independently against two domains:
 *   1. google.com               (well-known public domain with healthy DNS)
 *   2. no-email-setup-xyzabc123.com  (non-existent domain — tests "not found" path)
 *
 * Run with: node artifacts/api-server/test-dns.mjs
 */

import { promises as dns } from "dns";

// ── Inline implementations (mirrors dnsChecks.ts exactly) ─────────────────────

async function checkMX(domain) {
  try {
    const records = await dns.resolveMx(domain);
    return {
      check: "MX",
      success: true,
      found: records.length > 0,
      data: records,
      raw: JSON.stringify(records),
    };
  } catch (err) {
    return { check: "MX", success: false, found: false, error: err.code, raw: err.message };
  }
}

async function checkSPF(domain) {
  try {
    const records = await dns.resolveTxt(domain);
    const spfRecord = records.find((r) => r.join("").startsWith("v=spf1"));
    if (!spfRecord) {
      return { check: "SPF", success: true, found: false, data: null };
    }
    const spfString = spfRecord.join("");
    const lookupMechanisms = (spfString.match(/include:|a:|mx:|ptr:|exists:/g) || []).length;
    return {
      check: "SPF",
      success: true,
      found: true,
      data: spfString,
      lookupCount: lookupMechanisms,
      exceedsLimit: lookupMechanisms > 10,
      hardFail: spfString.includes("-all"),
      softFail: spfString.includes("~all"),
    };
  } catch (err) {
    return { check: "SPF", success: false, found: false, error: err.code, raw: err.message };
  }
}

async function checkDKIM(domain, selectors = ["selector1", "selector2", "google", "default", "k1"]) {
  const results = [];
  for (const selector of selectors) {
    try {
      const records = await dns.resolveTxt(`${selector}._domainkey.${domain}`);
      results.push({ selector, found: true, data: records.join("") });
    } catch (err) {
      results.push({ selector, found: false, error: err.code });
    }
  }
  const anyFound = results.some((r) => r.found);
  return { check: "DKIM", success: true, found: anyFound, selectorResults: results };
}

async function checkDMARC(domain) {
  try {
    const records = await dns.resolveTxt(`_dmarc.${domain}`);
    const dmarcRecord = records.find((r) => r.join("").startsWith("v=DMARC1"));
    if (!dmarcRecord) {
      return { check: "DMARC", success: true, found: false, data: null };
    }
    const dmarcString = dmarcRecord.join("");
    const policyMatch = dmarcString.match(/p=(\w+)/);
    return {
      check: "DMARC",
      success: true,
      found: true,
      data: dmarcString,
      policy: policyMatch ? policyMatch[1] : "unknown",
    };
  } catch (err) {
    return { check: "DMARC", success: false, found: false, error: err.code, raw: err.message };
  }
}

// ── Test runner ───────────────────────────────────────────────────────────────

function section(title) {
  console.log("\n" + "═".repeat(60));
  console.log(`  ${title}`);
  console.log("═".repeat(60));
}

function show(label, result) {
  console.log(`\n▶ ${label}`);
  console.log(JSON.stringify(result, null, 2));
}

async function runAll(domain) {
  section(`Testing domain: ${domain}`);
  show("checkMX", await checkMX(domain));
  show("checkSPF", await checkSPF(domain));
  show("checkDKIM", await checkDKIM(domain));
  show("checkDMARC", await checkDMARC(domain));
}

// Test against both domains
await runAll("google.com");
await runAll("no-email-setup-xyzabc123.com");

console.log("\n✅ Phase 1 test complete.\n");
