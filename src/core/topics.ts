import type { PolicyTopic } from "./types.js";

export interface TopicRule {
  topic: PolicyTopic;
  label: string;
  patterns: RegExp[];
  worseSignals: RegExp[];
  betterSignals: RegExp[];
}

const NEGATION_PREFIX_REGEX =
  /\b(?:do\s+not|does\s+not|don't|doesn't|will\s+not|won't|never|no\s+longer|not\s+permitted\s+to|prohibited\s+from|without)\b[^.]{0,40}$/i;

/**
 * Checks whether a regex match inside a line is preceded by an explicit negation
 * (e.g. "we do not train AI models" vs "we train AI models").
 */
export function matchesUnnegated(text: string, pattern: RegExp): boolean {
  const lines = text.split("\n");
  for (const line of lines) {
    const match = pattern.exec(line);
    if (!match) continue;
    const before = line.slice(0, match.index);
    if (!NEGATION_PREFIX_REGEX.test(before)) {
      return true;
    }
  }
  return false;
}

export const TOPIC_RULES: TopicRule[] = [
  {
    topic: "ai_training",
    label: "AI Training",
    patterns: [
      /\bai\s+model/i,
      /\bgenerative\s+ai\b/i,
      /\bmachine\s+learning\b/i,
      /\btrain(?:ing)?\s+(?:our\s+|third-party\s+|public\s+|foundation\s+|generative\s+)?(?:ai|models?|algorithms?)/i,
      /\bvoice\s+(?:data|inputs?|recordings?|cloning)\b/i,
      /\bderived\s+datasets?\b/i
    ],
    worseSignals: [
      /\bgrant\b.*\blicense\b.*\btrain/i,
      /\buse\s+(?:your\s+)?(?:files?|content|data|voice|recordings?|designs?)\s+(?:to\s+)?train/i,
      /\btrain\s+(?:our\s+|third-party\s+|public\s+|foundation\s+|generative\s+)?(?:ai|models?)/i,
      /\bretain(?:s|ed|ing)?\s+voice\s+(?:data|clips?|recordings?)/i,
      /\bmay\s+use\b.*\b(?:train|improve)\s+(?:our\s+)?(?:ai|machine\s+learning|models?)/i,
      /\bperpetual,\s+irrevocable,\s+royalty-free\b/i
    ],
    betterSignals: [
      /\b(?:do|does|will)\s+not\s+(?:use\b[^.]*\b)?train/i,
      /\bnever\s+(?:use\b[^.]*\b)?train/i,
      /\bexplicit\s+opt-in\b/i,
      /\bdeletes?\s+audio\s+clips?\s+immediately\b/i
    ]
  },
  {
    topic: "data_sharing",
    label: "Data Sharing",
    patterns: [
      /\bthird[- ]part(?:y|ies)\b/i,
      /\bdata\s+brokers?\b/i,
      /\bcommercial\s+partners?\b/i,
      /\bshare\b.*\b(?:personal\s+(?:data|information)|datasets?|voice)\b/i,
      /\bsell\b.*\bpersonal\s+information\b/i,
      /\baffiliates?\b.*\bmarketing\b/i
    ],
    worseSignals: [
      /\bshare\b.*\b(?:commercial\s+partners?|advertising\s+partners?|data\s+brokers?|third[- ]part(?:y|ies))\b/i,
      /\bmay\s+sell\b.*\bpersonal\s+information\b/i,
      /\bdisclose\b.*\bmarketing\s+partners?\b/i
    ],
    betterSignals: [
      /\b(?:do|does|will)\s+not\s+sell\b.*\bpersonal\s+information\b/i,
      /\b(?:do|does|will)\s+not\s+share\b.*\bthird[- ]part/i,
      /\bno\s+longer\s+share\b/i
    ]
  },
  {
    topic: "tracking",
    label: "Tracking & Telemetry",
    patterns: [
      /\btrack(?:ing|ers?)\b/i,
      /\btelemetry\b/i,
      /\bcross-site\b/i,
      /\bfingerprint(?:ing)?\b/i,
      /\bprecise\s+(?:location|geolocation)\b/i,
      /\bbehavioral\s+advertising\b/i
    ],
    worseSignals: [
      /\bcollect(?:s|ing)?\s+precise\s+(?:location|geolocation)\b/i,
      /\bcross-site\s+tracking\b/i,
      /\bdevice\s+fingerprint(?:ing)?\b/i,
      /\btargeted\s+advertising\b/i
    ],
    betterSignals: [
      /\bdisable\s+telemetry\b/i,
      /\bdo\s+not\s+track\b/i,
      /\bno\s+third-party\s+trackers?\b/i
    ]
  },
  {
    topic: "refunds",
    label: "Refunds",
    patterns: [
      /\brefund(?:s|ed|able)?\b/i,
      /\bnon-refundable\b/i,
      /\bchargeback\b/i,
      /\bcancel(?:lation)?\b.*\b(?:fee|refund|credit)\b/i
    ],
    worseSignals: [
      /\ball\s+(?:payments?|fees?|subscriptions?)\s+are\s+non-refundable\b/i,
      /\bno\s+refunds?\b/i,
      /\bnon-refundable\b/i,
      /\bremoved?\s+(?:the\s+)?refund\b/i
    ],
    betterSignals: [
      /\brefunded?\s+within\s+\d+\s+days\b/i,
      /\bfull\s+refund\b/i,
      /\bpro-?rated\s+refund\b/i
    ]
  },
  {
    topic: "arbitration",
    label: "Arbitration & Legal Rights",
    patterns: [
      /\barbitration\b/i,
      /\bclass\s+action\s+waiver\b/i,
      /\bwaive\b.*\b(?:class\s+action|jury\s+trial)\b/i,
      /\bmandatory\s+arbitration\b/i,
      /\bsmall\s+claims\s+court\b/i
    ],
    worseSignals: [
      /\bbinding\s+(?:individual\s+)?arbitration\b/i,
      /\bmandatory\s+arbitration\b/i,
      /\bwaive\b.*\bclass\s+action\b/i,
      /\bexclusively\s+through\s+binding\s+arbitration\b/i
    ],
    betterSignals: [
      /\bno\s+longer\s+require\s+arbitration\b/i,
      /\bremoved?\s+mandatory\s+arbitration\b/i,
      /\bright\s+to\s+sue\s+in\s+court\b/i
    ]
  },
  {
    topic: "account_deletion",
    label: "Account Deletion & Retention",
    patterns: [
      /\baccount\s+deletion\b/i,
      /\bdelete\s+your\s+(?:account|workspace|data)\b/i,
      /\berase\s+personal\s+data\b/i,
      /\bpurged?\b.*\bdays\b/i,
      /\bretain\b.*\bafter\s+(?:deletion|termination)\b/i
    ],
    worseSignals: [
      /\bretain\b.*\b(?:indefinitely|up\s+to\s+\d+\s+years?|after\s+account\s+deletion)\b/i,
      /\bcannot\s+be\s+deleted\b/i,
      /\bmay\s+keep\s+copies?\s+indefinitely\b/i
    ],
    betterSignals: [
      /\berase\s+personal\s+data\s+within\s+(?:[1-9]|[1-2]\d|30)\s+days\b/i,
      /\bpurged?\s+from\s+active\s+systems?\s+within\s+(?:[1-9]|1[0-4])\s+days\b/i,
      /\bimmediate(?:ly)?\s+delet(?:e|ion)\b/i
    ]
  },
  {
    topic: "price",
    label: "Price & Billing",
    patterns: [
      /\bpric(?:e|es|ing)\b/i,
      /\bsubscription\s+fees?\b/i,
      /\bauto(?:matic(?:ally)?)?[- ]renew/i,
      /\bincrease\s+(?:our\s+)?(?:prices?|fees?)\b/i,
      /\bbilling\b/i
    ],
    worseSignals: [
      /\bincrease\s+(?:our\s+)?(?:prices?|fees?)\s+(?:at\s+any\s+time|without\s+(?:prior\s+)?notice)\b/i,
      /\bnew\s+(?:surcharge|fee)\b/i,
      /\bprice\s+increase\b/i
    ],
    betterSignals: [
      /\b30\s+days?\s+advance\s+notice\b/i,
      /\bprice\s+lock\b/i,
      /\breduc(?:e|ed)\s+(?:subscription\s+)?fees?\b/i
    ]
  }
];

export function classifyTopics(text: string): PolicyTopic[] {
  const matched: PolicyTopic[] = [];
  for (const rule of TOPIC_RULES) {
    if (rule.patterns.some((p) => p.test(text))) {
      matched.push(rule.topic);
    }
  }
  return matched;
}

export function getTopicRule(topic: PolicyTopic): TopicRule {
  const found = TOPIC_RULES.find((r) => r.topic === topic);
  if (!found) {
    throw new Error(`Unknown topic: ${topic}`);
  }
  return found;
}
