import { InvoiceCause } from "@softrix/shared";

// One piece of evidence, as the rules see it.
export interface RuleEvidence {
  id: string;
  summary: string;
  excerpt: string | null;
  occurredAt: Date | null;
}

export interface RuleResult {
  cause: InvoiceCause;
  confidence: number; // 0 to 1
  citedText: string[]; // the exact sentences the decision is based on
  evidenceIds: string[]; // which evidence those sentences came from
}

interface Rule {
  cause: InvoiceCause;
  confidence: number;
  // Every pattern in `all` must appear; none in `not` may appear.
  all: RegExp[];
  not?: RegExp[];
}

// Checked from top to bottom; the first rule that matches an email wins.
// Order matters: a named document (W-9, insurance certificate) comes first,
// because "rejected until we get your W-9" is fixed by sending the W-9.
const RULES: Rule[] = [
  {
    cause: "MISSING_DOCUMENT",
    confidence: 0.9,
    all: [/\b(w-?9|certificate of insurance|insurance certificate|coi|tax form)\b/i],
  },
  {
    cause: "REJECTED_IN_ARIBA",
    confidence: 0.9,
    all: [
      /\b(rejected|declined|returned)\b/i,
      /\b(po|purchase order|amount|price|quantity|mismatch|incorrect|wrong|invalid|missing)\b/i,
    ],
  },
  {
    cause: "REJECTED_IN_ARIBA",
    confidence: 0.8,
    all: [/\b(rejected|declined)\b/i],
  },
  {
    // The buyer has the invoice but questions or disagrees with it.
    cause: "DISPUTED",
    confidence: 0.8,
    all: [
      /\b(disput\w*|discrepanc\w*|question(s)? (about|regarding|on)|clarif\w*|breakdown|overbill\w*|overcharg\w*|(do(es)?n't|do(es)? not) (match|agree)|not what we (ordered|agreed))\b/i,
    ],
  },
  {
    cause: "MISSING_DOCUMENT",
    confidence: 0.75,
    all: [
      /\b(missing|required|need|please (send|provide|attach|upload))\b[^.\n]{0,40}\b(document|attachment|form|certificate|paperwork)s?\b/i,
    ],
  },
  {
    cause: "PENDING_APPROVAL",
    confidence: 0.85,
    all: [/\b(pending|awaiting|waiting (for|on)|routed for|sitting in|in) (an? )?(manager'?s? )?approvals?\b/i],
  },
  {
    cause: "PENDING_APPROVAL",
    confidence: 0.75,
    all: [/\bapprover\b/i],
    not: [/\bapproved\b/i],
  },
  {
    cause: "APPROVED_NOT_PAID",
    confidence: 0.85,
    all: [/\bapproved\b/i, /\b(payment|pay|paid|remittance|payment run|net \d+)\b/i],
    not: [/\b(pending|awaiting|waiting for) approval\b/i, /\bnot (been |yet been )?approved\b/i],
  },
  {
    cause: "NOT_IN_ARIBA",
    confidence: 0.8,
    all: [
      /\b(not (found|received|showing|visible)|no record of|can(no|')t (find|see|locate)|did(n't| not) receive|have(n't| not) received)\b/i,
    ],
    not: [/\bpayment\b/i],
  },
];

// Split text into sentences, so we can quote just the part that matters.
// Emails often wrap long lines, so a single line break is just a space;
// only a blank line (new paragraph) or end punctuation ends a sentence.
function sentences(text: string): string[] {
  return text
    .replace(/\r/g, "")
    .replace(/([^\n])\n(?!\n)/g, "$1 ")
    .split(/(?<=[.!?])\s+|\n{2,}/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// Does the rule match? If so, return the sentence(s) that show it.
// Quotes come from the email body when possible, otherwise from the subject line.
function match(rule: Rule, item: RuleEvidence): string[] | null {
  const text = `${item.summary}\n${item.excerpt ?? ""}`;
  if (!rule.all.every((p) => p.test(text))) return null;
  if (rule.not?.some((p) => p.test(text))) return null;
  const pick = (t: string) => sentences(t).filter((s) => rule.all.some((p) => p.test(s)));
  const quoted = item.excerpt ? pick(item.excerpt) : [];
  const fallback = quoted.length > 0 ? quoted : pick(item.summary);
  return fallback.length > 0 ? fallback.slice(0, 2) : [text.slice(0, 200)];
}

function firstMatch(item: RuleEvidence): { rule: Rule; quoted: string[] } | null {
  for (const rule of RULES) {
    const quoted = match(rule, item);
    if (quoted) return { rule, quoted };
  }
  return null;
}

// Longest (most informative) sentences first; drop very short ones such as
// "Ariba status: Rejected." when something more specific is available.
function bestQuotes(quotes: string[]): string[] {
  const unique = [...new Set(quotes)].sort((a, b) => b.length - a.length);
  const specific = unique.filter((q) => q.length >= 35);
  return (specific.length > 0 ? specific : unique).slice(0, 3);
}

// Decide why an invoice is stuck from the evidence found so far.
// The newest email that says something clear decides the cause, because the
// latest message is the current state (e.g. "rejected", then later "approved").
// Other emails that agree raise the confidence a little.
export function diagnoseWithRules(items: RuleEvidence[]): RuleResult {
  const newestFirst = [...items].sort(
    (a, b) => (b.occurredAt?.getTime() ?? 0) - (a.occurredAt?.getTime() ?? 0),
  );

  const matches: { item: RuleEvidence; rule: Rule; quoted: string[] }[] = [];
  for (const item of newestFirst) {
    const hit = firstMatch(item);
    if (hit) matches.push({ item, ...hit });
  }

  if (matches.length === 0) {
    return { cause: "UNKNOWN", confidence: 0, citedText: [], evidenceIds: [] };
  }

  const winner = matches[0];
  const agreeing = matches.filter((m) => m.rule.cause === winner.rule.cause);
  let confidence = Math.min(0.95, winner.rule.confidence + 0.05 * (agreeing.length - 1));

  // Something newer arrived that the rules can't read (e.g. "we have questions
  // about this invoice"). The older clear message may be out of date, so be less
  // sure: below the threshold the AI (or a person) takes a look.
  const winnerTime = winner.item.occurredAt?.getTime() ?? 0;
  const newerUnclear = items.some(
    (e) => (e.occurredAt?.getTime() ?? 0) > winnerTime && !matches.some((m) => m.item.id === e.id),
  );
  if (newerUnclear) confidence -= 0.2;

  return {
    cause: winner.rule.cause,
    confidence: Math.round(confidence * 100) / 100,
    citedText: bestQuotes(agreeing.flatMap((m) => m.quoted)),
    evidenceIds: agreeing.map((m) => m.item.id),
  };
}
