import { GoogleGenerativeAI } from "@google/generative-ai";
import { checkMX, checkSPF, checkDKIM, checkDMARC } from "./dnsChecks.js";
import type {
  MXResult,
  SPFResult,
  DKIMResult,
  DMARCResult,
} from "./dnsChecks.js";

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY ?? "");

type CheckResult = MXResult | SPFResult | DKIMResult | DMARCResult;

const AVAILABLE_CHECKS: Record<
  string,
  (domain: string) => Promise<CheckResult>
> = {
  MX: checkMX,
  SPF: checkSPF,
  DKIM: checkDKIM,
  DMARC: checkDMARC,
};

export interface TraceStep {
  type: "reasoning" | "check_result" | "error";
  step?: number;
  reasoning?: string;
  hypotheses?: string[];
  nextCheck?: string | null;
  diagnosis?: string | null;
  recommendation?: string | null;
  plainLanguageSummary?: string | null;
  check?: string;
  result?: CheckResult;
  message?: string;
  raw?: string;
}

const SYSTEM_PROMPT = `You are an expert email/DNS diagnostic engineer — think of yourself as a senior deliverability engineer at a major ESP who has seen every mail configuration issue in the wild.

You have access to four DNS checks: MX, SPF, DKIM, DMARC.

Given a user's symptom description, reason step-by-step like a real engineer:
1. Form a hypothesis list of likely causes based on the symptom
2. Decide which ONE check to run next (most diagnostic value first)
3. After each result, interpret it carefully and rule causes in or out
4. Continue until you reach a confident diagnosis or have run all relevant checks

CRITICAL INTERPRETATION RULES — get these wrong and the diagnosis is worse than useless:

MX: If missing, mail cannot be received at all. If found, record which provider (e.g. outlook.com = M365, google.com = Google Workspace).

SPF: p=none means NONE — the domain owner has not configured SPF. Missing SPF lets any server send on behalf of the domain. ~all (softfail) means receiving servers may accept but flag. -all (hardfail) means strict rejection of unlisted senders. Lookup count > 10 causes SPF to permerror (treated as fail by receivers).

DKIM: This check probes a fixed set of common selectors (selector1, selector2, google, default, k1). NOT FINDING A DKIM RECORD AT THESE SELECTORS DOES NOT MEAN DKIM IS BROKEN OR MISCONFIGURED. Many providers (Google Workspace, Office 365, custom setups) use non-guessable, rotated, or provider-specific selector names. If DKIM comes back found:false, your interpretation MUST be: "Could not locate DKIM at common selectors — provider may use non-standard selector names; DKIM presence is inconclusive from this check alone." Only treat DKIM as a confirmed problem if you have other corroborating evidence.

DMARC: p=none means monitoring only — no enforcement action is taken even if SPF/DKIM fail. Receiving servers will NOT reject or quarantine based on DMARC when p=none. This is a very common reason emails go to spam despite having SPF/DKIM. p=quarantine = flagged/spam-foldered. p=reject = rejected outright. A missing DMARC record means no policy at all.

SPAM DELIVERY ISSUES: When symptom is "going to spam" — DMARC p=none is a strong contributing factor. SPF softfail (~all) combined with no/weak DMARC is a classic spam-folder recipe. Missing or inconclusive DKIM is a risk factor but not conclusive on its own given the selector limitation.

IMPORTANT: You MUST respond ONLY with a raw JSON object. Do not include markdown formatting, code fences, backticks, or any text before or after the JSON. Return this exact structure:
{
  "reasoning": "your step-by-step thinking about what the evidence means",
  "hypotheses": ["current", "possible", "causes", "ranked by likelihood"],
  "nextCheck": "MX" | "SPF" | "DKIM" | "DMARC" | null,
  "diagnosis": null | "final diagnosis text — set this when you have reached a confident conclusion",
  "recommendation": null | "specific, actionable fix — set this alongside diagnosis",
  "plainLanguageSummary": null | "ONLY set this alongside diagnosis. Write 2-3 sentences for someone with ZERO technical knowledge. ABSOLUTE RULES: (1) Never use SPF, DKIM, DMARC, MX, DNS, p=none, TTL, selector, SMTP, or any protocol acronym or technical term whatsoever. (2) Replace technical concepts with plain descriptions: use 'email security settings' instead of SPF/DKIM/DMARC, 'email routing' instead of MX, 'protection against fake senders' for authentication concepts. (3) Focus entirely on practical impact — what does this mean for the user's emails right now? Will they land in spam? Can they be spoofed? (4) Do NOT lightly rephrase the diagnosis field — genuinely translate it into everyday language a non-technical business owner would understand on first read."
}

Set nextCheck to null ONLY when you have reached a diagnosis or genuinely exhausted useful checks.
Set diagnosis, recommendation, and plainLanguageSummary together — never one without the others.`;

export async function runDiagnosis(
  symptom: string,
  domain: string,
  onStep?: (step: TraceStep) => void
): Promise<TraceStep[]> {
  const trace: TraceStep[] = [];

  const model = genAI.getGenerativeModel({
    model: "gemini-3.1-flash-lite",
    systemInstruction: SYSTEM_PROMPT,
  });

  // Gemini uses alternating user/model roles
  // We build the history array and append to it as we go
  const history: Array<{
    role: "user" | "model";
    parts: Array<{ text: string }>;
  }> = [];

  const MAX_STEPS = 6;
  let stepCount = 0;

  // First user message
  let currentUserMessage = `Symptom: "${symptom}"\nDomain: ${domain}\n\nBegin your diagnostic reasoning.`;

  while (stepCount < MAX_STEPS) {
    stepCount++;

    // Start a chat with accumulated history so far
    const chat = model.startChat({ history });

    const result = await chat.sendMessage(currentUserMessage);
    const responseText = result.response.text();

    // Record this exchange in history for the next iteration
    history.push({ role: "user", parts: [{ text: currentUserMessage }] });
    history.push({ role: "model", parts: [{ text: responseText }] });

    let parsed: {
      reasoning: string;
      hypotheses: string[];
      nextCheck: string | null;
      diagnosis: string | null;
      recommendation: string | null;
      plainLanguageSummary: string | null;
    };

    try {
      // Strip markdown code fences if the model wraps JSON in them
      const cleaned = responseText
        .replace(/^```(?:json)?\s*/m, "")
        .replace(/\s*```\s*$/m, "")
        .trim();
      parsed = JSON.parse(cleaned);
    } catch {
      const errStep: TraceStep = {
        type: "error",
        message: "Failed to parse AI response",
        raw: responseText,
      };
      trace.push(errStep);
      onStep?.(errStep);
      break;
    }

    const reasoningStep: TraceStep = {
      type: "reasoning",
      step: stepCount,
      ...parsed,
    };
    trace.push(reasoningStep);
    onStep?.(reasoningStep);

    // Diagnosis reached — stop
    if (parsed.diagnosis) break;

    // No next check decided — stop
    if (!parsed.nextCheck || !AVAILABLE_CHECKS[parsed.nextCheck]) break;

    // Run the DNS check
    const checkFn = AVAILABLE_CHECKS[parsed.nextCheck];
    const checkResult = await checkFn(domain);

    const checkStep: TraceStep = {
      type: "check_result",
      step: stepCount,
      check: parsed.nextCheck,
      result: checkResult,
    };
    trace.push(checkStep);
    onStep?.(checkStep);

    // Next user message feeds the DNS result back to the model
    currentUserMessage = `Result of ${parsed.nextCheck} check:\n${JSON.stringify(checkResult, null, 2)}\n\nInterpret this result, update your hypotheses, and decide the next step.`;
  }

  return trace;
}
