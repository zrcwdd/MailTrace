import { promises as dns } from "dns";

export interface MXResult {
  check: "MX";
  success: boolean;
  found: boolean;
  data?: Array<{ exchange: string; priority: number }>;
  raw?: string;
  error?: string;
}

export interface SPFResult {
  check: "SPF";
  success: boolean;
  found: boolean;
  data?: string | null;
  lookupCount?: number;
  exceedsLimit?: boolean;
  hardFail?: boolean;
  softFail?: boolean;
  error?: string;
  raw?: string;
}

export interface DKIMSelectorResult {
  selector: string;
  found: boolean;
  data?: string;
  error?: string;
}

export interface DKIMResult {
  check: "DKIM";
  success: boolean;
  found: boolean;
  selectorResults: DKIMSelectorResult[];
  error?: string;
}

export interface DMARCResult {
  check: "DMARC";
  success: boolean;
  found: boolean;
  data?: string | null;
  policy?: string;
  error?: string;
  raw?: string;
}

export async function checkMX(domain: string): Promise<MXResult> {
  try {
    const records = await dns.resolveMx(domain);
    return {
      check: "MX",
      success: true,
      found: records.length > 0,
      data: records,
      raw: JSON.stringify(records),
    };
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    return {
      check: "MX",
      success: false,
      found: false,
      error: e.code,
      raw: e.message,
    };
  }
}

export async function checkSPF(domain: string): Promise<SPFResult> {
  try {
    const records = await dns.resolveTxt(domain);
    const spfRecord = records.find((r) => r.join("").startsWith("v=spf1"));
    if (!spfRecord) {
      return { check: "SPF", success: true, found: false, data: null };
    }
    const spfString = spfRecord.join("");
    // Count DNS lookups within SPF (include:, a:, mx:, ptr:, exists: each count as 1 lookup,
    // max 10 allowed per RFC 7208)
    const lookupMechanisms = (
      spfString.match(/include:|a:|mx:|ptr:|exists:/g) || []
    ).length;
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
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    return {
      check: "SPF",
      success: false,
      found: false,
      error: e.code,
      raw: e.message,
    };
  }
}

export async function checkDKIM(
  domain: string,
  selectors: string[] = ["selector1", "selector2", "google", "default", "k1"]
): Promise<DKIMResult> {
  const results: DKIMSelectorResult[] = [];
  for (const selector of selectors) {
    try {
      const records = await dns.resolveTxt(`${selector}._domainkey.${domain}`);
      results.push({ selector, found: true, data: records.join("") });
    } catch (err: unknown) {
      const e = err as NodeJS.ErrnoException;
      results.push({ selector, found: false, error: e.code });
    }
  }
  const anyFound = results.some((r) => r.found);
  return { check: "DKIM", success: true, found: anyFound, selectorResults: results };
}

export async function checkDMARC(domain: string): Promise<DMARCResult> {
  try {
    const records = await dns.resolveTxt(`_dmarc.${domain}`);
    const dmarcRecord = records.find((r) =>
      r.join("").startsWith("v=DMARC1")
    );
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
      policy: policyMatch ? policyMatch[1] : "unknown", // none, quarantine, reject
    };
  } catch (err: unknown) {
    const e = err as NodeJS.ErrnoException;
    return {
      check: "DMARC",
      success: false,
      found: false,
      error: e.code,
      raw: e.message,
    };
  }
}
