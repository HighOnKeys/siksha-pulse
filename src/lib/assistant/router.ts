import { aggregateBlocks, aggregateDistricts, compareMetrics, computeMetrics, filterRecords } from "@/lib/metrics/aggregate";
import { assessMetrics } from "@/lib/metrics/risk";
import { buildReviewSummary, type DatasetLike } from "@/lib/services/program";
import { computeGrantFinance, recomputeGrantPerformance } from "@/lib/grants/compute";
import type { GrantDataset } from "@/lib/data/grants-ingest";
import { SMALL_SAMPLE_SCHOOLS } from "@/lib/config/risk";
import { fmtInt, fmtPct, fmtPp, monthLabel, shortBlock } from "@/lib/format";
import type { MonthKey, ReportSourceFact } from "@/lib/types";

export type Intent =
  | "evidence_gaps"
  | "change"
  | "blocks_attention"
  | "explain_district"
  | "summarize_month"
  | "grant_section"
  | "discussion"
  | "attendance_low"
  | "top_performers"
  | "unsupported";

export interface AssistantAnswer {
  intent: Intent;
  title: string;
  paragraphs: string[];
  facts: ReportSourceFact[];
  link?: { href: string; label: string };
  supported: boolean;
}

export const SUGGESTED_QUESTIONS = [
  "Which districts have the largest evidence gaps?",
  "What changed between July and September?",
  "Which blocks require immediate attention?",
  "Explain why District AA is classified as it is",
  "Summarize September program performance",
  "Generate a grant reporting section for Grant BB",
  "What are the most important discussion points?",
];

const NOT_IN_DATA = /\b(gender|girls?|boys?|test scores?|learning outcomes?|exam|marks|teacher names?|salar(y|ies)|caste|dropout|weather|budget forecast|next year|2026|2024)\b/i;
const MONTHS: Record<string, MonthKey> = { july: "2025-07", jul: "2025-07", august: "2025-08", aug: "2025-08", september: "2025-09", sept: "2025-09", sep: "2025-09" };

export function detectMonths(q: string): MonthKey[] {
  const found: MonthKey[] = [];
  for (const m of q.toLowerCase().match(/\b(july|jul|august|aug|september|sept|sep)\b|\b2025-0[789]\b/g) ?? []) {
    const k = MONTHS[m] ?? m;
    if (!found.includes(k)) found.push(k);
  }
  return found;
}

export function classifyIntent(q: string): Intent {
  const s = q.toLowerCase();
  if (NOT_IN_DATA.test(s)) return "unsupported";
  if (/\bgrant\b|donor|\bgrant_/.test(s)) return "grant_section";
  if (/district [a-z]{1,2}\b/.test(s) && /(why|explain|risk|status|classif|how is|doing)/.test(s)) return "explain_district";
  if (/evidence/.test(s) && /(gap|lowest|largest|worst|missing|weak|low)/.test(s)) return "evidence_gaps";
  if (/block/.test(s) && /(attention|immediate|critical|priority|worst|urgent|risk)/.test(s)) return "blocks_attention";
  if (/discussion|talking point|leadership|agenda/.test(s)) return "discussion";
  if (/(chang|compare|between|trend|improv|declin|movement)/.test(s)) return "change";
  if (/(summar|overview|how did|performance)/.test(s)) return "summarize_month";
  if (/attendance/.test(s)) return "attendance_low";
  if (/(best|top|highest|strong)/.test(s)) return "top_performers";
  if (/district [a-z]{1,2}\b/.test(s)) return "explain_district";
  return "unsupported";
}

let factSeq = 0;
const fact = (label: string, display: string, source: string, calculation: string, value: string | number | null = display): ReportSourceFact => ({
  id: `Q${++factSeq}`,
  category: "program",
  label,
  value,
  display,
  source,
  calculation,
});

export function answerQuestion(ds: DatasetLike & { grants: GrantDataset }, question: string, selectedMonth?: MonthKey): AssistantAnswer {
  factSeq = 0;
  const intent = classifyIntent(question);
  const months = detectMonths(question);
  const latest = ds.months[ds.months.length - 1];
  const month = (months.length === 1 ? months[0] : selectedMonth && ds.months.includes(selectedMonth) ? selectedMonth : latest) as MonthKey;
  const SRC = `PBL CSV · ${monthLabel(month)}`;

  switch (intent) {
    case "unsupported": {
      const match = question.match(NOT_IN_DATA);
      return {
        intent,
        supported: false,
        title: "This can't be answered from the dataset",
        paragraphs: [
          match
            ? `The supplied data does not contain information about “${match[0]}”. SikshaPulse only answers from the PBL school responses (participation, evidence, enrollment, attendance by district, block, grade and subject for July–September 2025) and the grant finance, performance and evidence files.`
            : "I couldn't map this question to a supported analysis. I only answer from the computed program and grant facts, and I don't guess.",
          `Try one of: ${SUGGESTED_QUESTIONS.slice(0, 4).join(" · ")}`,
        ],
        facts: [],
      };
    }
    case "evidence_gaps": {
      const d = aggregateDistricts(ds.records, { month }, ds.months).filter((x) => x.metrics.evidence.value !== null);
      const ranked = [...d].sort((a, b) => a.metrics.evidence.value! - b.metrics.evidence.value!);
      const main = ranked.filter((x) => x.metrics.totalSchools >= SMALL_SAMPLE_SCHOOLS).slice(0, 5);
      const small = ranked.filter((x) => x.metrics.totalSchools < SMALL_SAMPLE_SCHOOLS).slice(0, 3);
      const facts = main.map((x) => fact(x.name, `${fmtPct(x.metrics.evidence.value)} (${x.metrics.evidenceSchools}/${x.metrics.participatingSchools})`, SRC, "conducted AND evidence ÷ conducted", x.metrics.evidence.value));
      return {
        intent,
        supported: true,
        title: `Largest evidence gaps — ${monthLabel(month)}`,
        paragraphs: [
          `Among districts with at least ${SMALL_SAMPLE_SCHOOLS} schools, the lowest evidence-submission rates are: ${main.map((x) => `${x.name} ${fmtPct(x.metrics.evidence.value)} (${fmtInt(x.metrics.participatingSchools - x.metrics.evidenceSchools)} schools conducted PBL without evidence, ${fmtPp(x.risk.indicators[1].gapToTarget)} below target)`).join("; ")}.`,
          small.length ? `Small districts (fewer than ${SMALL_SAMPLE_SCHOOLS} schools) with low rates, interpret with caution: ${small.map((x) => `${x.name} ${fmtPct(x.metrics.evidence.value)} of ${x.metrics.participatingSchools}`).join("; ")}.` : "",
        ].filter(Boolean),
        facts,
        link: { href: `/program?month=${month}`, label: "Open district table" },
      };
    }
    case "change": {
      const from = (months.length >= 2 ? months[0] : ds.months[0]) as MonthKey;
      const to = (months.length >= 2 ? months[months.length - 1] : month === from ? latest : month) as MonthKey;
      const a = computeMetrics(filterRecords(ds.records, { month: from }), from);
      const b = computeMetrics(filterRecords(ds.records, { month: to }), to);
      const c = compareMetrics(b, a);
      const rows = (["participation", "evidence", "attendance"] as const).map((k) => fact(`${k} ${monthLabel(from, true)} → ${monthLabel(to, true)}`, `${fmtPct(c[k].previous)} → ${fmtPct(c[k].current)} (${fmtPp(c[k].absoluteChange, 1, true)}; relative ${c[k].relativeChange?.toFixed(1)}%)`, "PBL CSVs", "Σ numerators ÷ Σ denominators per month", c[k].absoluteChange));
      const dA = aggregateDistricts(ds.records, { month: to }, ds.months);
      const fromRows = new Map(aggregateDistricts(ds.records, { month: from }, ds.months).map((x) => [x.name, x]));
      const moves = dA
        .filter((x) => x.metrics.totalSchools >= SMALL_SAMPLE_SCHOOLS)
        .map((x) => ({ name: x.name, d: ((x.metrics.attendance.value ?? 0) - (fromRows.get(x.name)?.metrics.attendance.value ?? 0)) * 100 }))
        .sort((p, q) => q.d - p.d);
      return {
        intent,
        supported: true,
        title: `What changed: ${monthLabel(from)} → ${monthLabel(to)}`,
        paragraphs: [
          `Participation moved ${rows[0].display}, evidence submission ${rows[1].display}, and attendance ${rows[2].display}. Percentage-point (pp) change is the difference in rates; relative change is that difference divided by the starting rate.`,
          `Largest attendance gains (districts ≥ ${SMALL_SAMPLE_SCHOOLS} schools): ${moves.slice(0, 3).map((x) => `${x.name} ${fmtPp(x.d, 1, true)}`).join(", ")}. Smallest: ${moves.slice(-3).reverse().map((x) => `${x.name} ${fmtPp(x.d, 1, true)}`).join(", ")}.`,
          "These are descriptive comparisons of the same 2,300 schools; they do not establish what caused the movement.",
        ],
        facts: rows,
        link: { href: `/?month=${to}`, label: "Open executive overview" },
      };
    }
    case "blocks_attention": {
      const blocks = aggregateBlocks(ds.records, { month }, ds.months).filter((b) => b.risk.priority === "P1").slice(0, 6);
      return {
        intent,
        supported: true,
        title: `Blocks requiring immediate attention — ${monthLabel(month)}`,
        paragraphs: blocks.length
          ? [
              `${blocks.length} highest-priority Critical blocks (ranked by total gap to target, then size):`,
              ...blocks.map((b) => `${b.district} › ${shortBlock(b.name)} (${b.metrics.totalSchools} schools): ${b.risk.explanation}`),
            ]
          : ["No block is classified Critical this month."],
        facts: blocks.map((b) => fact(b.name, `${b.risk.overallStatus}; attendance ${fmtPct(b.metrics.attendance.value)}, participation ${fmtPct(b.metrics.participation.value)}, evidence ${fmtPct(b.metrics.evidence.value)}`, SRC, "Risk engine: worst indicator status", b.risk.gapScore)),
        link: { href: `/risk?month=${month}`, label: "Open risk & gap engine" },
      };
    }
    case "explain_district": {
      const m = question.match(/district ([a-z]{1,2})\b/i);
      const name = m ? `District ${m[1].toUpperCase()}` : "";
      if (!ds.districts.includes(name))
        return { intent: "unsupported", supported: false, title: "District not found", paragraphs: [`“${name || "That district"}” is not in the dataset. Available districts run from District A to District AL (synthetic labels).`], facts: [] };
      const recs = filterRecords(ds.records, { month, district: name });
      const metrics = computeMetrics(recs, month);
      const risk = assessMetrics(metrics);
      return {
        intent,
        supported: true,
        title: `${name} — ${risk.overallStatus} (${monthLabel(month)})`,
        paragraphs: [risk.explanation, ...risk.indicators.map((i) => `${i.explanation} Suggested follow-up: ${i.followUp}`)],
        facts: risk.indicators.map((i) => fact(`${name} ${i.label}`, `${fmtPct(i.value)} → ${i.status}`, SRC, `${fmtInt(i.numerator)} ÷ ${fmtInt(i.denominator)}`, i.value)),
        link: { href: `/program?month=${month}&district=${encodeURIComponent(name)}`, label: `Drill into ${name}` },
      };
    }
    case "summarize_month": {
      const metrics = computeMetrics(filterRecords(ds.records, { month }), month);
      const risk = assessMetrics(metrics);
      const d = aggregateDistricts(ds.records, { month }, ds.months);
      const count = (s: string) => d.filter((x) => x.risk.overallStatus === s).length;
      return {
        intent,
        supported: true,
        title: `${monthLabel(month)} program summary`,
        paragraphs: [
          `${fmtInt(metrics.participatingSchools)} of ${fmtInt(metrics.totalSchools)} schools conducted PBL (${fmtPct(metrics.participation.value)}). ${fmtPct(metrics.evidence.value)} of those submitted evidence. Attendance was ${fmtPct(metrics.attendance.value)} of ${fmtInt(metrics.attendanceSeatSessions)} enrolled seat-sessions. Overall status: ${risk.overallStatus}.`,
          `District status: ${count("On Track")} On Track, ${count("Behind")} Behind, ${count("At Risk")} At Risk, ${count("Critical")} Critical (status = worst of the three indicators).`,
        ],
        facts: risk.indicators.map((i) => fact(i.label, fmtPct(i.value), SRC, `${fmtInt(i.numerator)} ÷ ${fmtInt(i.denominator)}`, i.value)),
        link: { href: `/review?month=${month}`, label: "Open review center" },
      };
    }
    case "grant_section": {
      const code = question.toUpperCase().match(/\b(AA|BB|CC)\b/)?.[1];
      const profile = ds.grants.profiles.find((p) => code && p.grantId.includes(`_${code}_`));
      if (!profile)
        return {
          intent,
          supported: true,
          title: "Which grant?",
          paragraphs: [`Please name a grant: ${ds.grants.profiles.map((p) => `${p.grantName} (${p.grantId})`).join(", ")}. The full report builder with source panel is on the Grant Reporting page.`],
          facts: [],
          link: { href: "/grants", label: "Open grant reporting" },
        };
      const fin = computeGrantFinance(ds.grants.finance, profile.grantId, month);
      const perf = recomputeGrantPerformance(ds.records, profile.coveredDistricts, month);
      const pm = perf.metrics;
      return {
        intent,
        supported: true,
        title: `${profile.grantName} — ${monthLabel(month)}`,
        paragraphs: [
          `${profile.grantName} (${profile.grantId}, ${profile.donor} — synthetic) covers ${profile.coveredDistricts.join(", ")}.`,
          fin ? `Cumulative utilization is ${fmtInt(fin.cumulativeUtilized)} of ${fmtInt(fin.approvedBudget)} approved units (${fmtPct(fin.cumulativeUtilizationRate)}); ${fmtInt(fin.monthlyUtilized)} units were utilized this month.` : "No finance rows for this month.",
          `PBL completion ${fmtPct(pm.participation.value)} (${fmtInt(pm.participatingSchools)}/${fmtInt(pm.totalSchools)}), evidence submission ${fmtPct(pm.evidence.value)} of PBL-conducting schools, attendance ${fmtPct(pm.attendance.value)}. Engine status: ${perf.risk.overallStatus}.`,
          "Open the Grant Reporting page for the full report section, milestone status, evidence gallery and per-claim source panel.",
        ],
        facts: [
          fact("Cumulative utilization", fmtPct(fin?.cumulativeUtilizationRate), "01_Grant_Profile_and_Finance.csv", "Σ cumulative ÷ approved (once per grant)"),
          fact("PBL completion", fmtPct(pm.participation.value), "PBL CSV (covered districts)", "conducted ÷ records"),
          fact("Evidence submission", fmtPct(pm.evidence.value), "PBL CSV (covered districts)", "evidence ÷ conducted"),
          fact("Attendance", fmtPct(pm.attendance.value), "PBL CSV (covered districts)", "attendance ÷ (2 × enrollment)"),
        ],
        link: { href: `/grants?grant=${profile.grantId}&month=${month}`, label: "Open grant report builder" },
      };
    }
    case "discussion": {
      const r = buildReviewSummary(ds, { month });
      return {
        intent,
        supported: true,
        title: `Discussion points — ${monthLabel(month)}`,
        paragraphs: r.sections.discussion,
        facts: r.sections.priorityIndicators.map((i) => fact(i.label, `${fmtPct(i.value)} (${i.status})`, SRC, `${fmtInt(i.numerator)} ÷ ${fmtInt(i.denominator)}`, i.value)),
        link: { href: `/review?month=${month}`, label: "Open review center" },
      };
    }
    case "attendance_low": {
      const d = aggregateDistricts(ds.records, { month }, ds.months).filter((x) => x.metrics.totalSchools >= SMALL_SAMPLE_SCHOOLS);
      const low = [...d].sort((a, b) => (a.metrics.attendance.value ?? 1) - (b.metrics.attendance.value ?? 1)).slice(0, 5);
      return {
        intent,
        supported: true,
        title: `Lowest attendance districts — ${monthLabel(month)}`,
        paragraphs: [`Lowest attendance among districts with ≥ ${SMALL_SAMPLE_SCHOOLS} schools: ${low.map((x) => `${x.name} ${fmtPct(x.metrics.attendance.value)} (${x.risk.indicators[2].status})`).join("; ")}.`],
        facts: low.map((x) => fact(x.name, fmtPct(x.metrics.attendance.value), SRC, `${fmtInt(x.metrics.totalAttendance)} ÷ ${fmtInt(x.metrics.attendanceSeatSessions)}`, x.metrics.attendance.value)),
        link: { href: `/program?month=${month}`, label: "Open program intelligence" },
      };
    }
    case "top_performers": {
      const d = aggregateDistricts(ds.records, { month }, ds.months).filter((x) => x.metrics.totalSchools >= SMALL_SAMPLE_SCHOOLS);
      const top = [...d].sort((a, b) => a.risk.gapScore - b.risk.gapScore).slice(0, 5);
      return {
        intent,
        supported: true,
        title: `Highest-performing districts — ${monthLabel(month)}`,
        paragraphs: [`Smallest total gap to the 75% target (districts ≥ ${SMALL_SAMPLE_SCHOOLS} schools): ${top.map((x) => `${x.name} (${x.risk.overallStatus}; participation ${fmtPct(x.metrics.participation.value)}, evidence ${fmtPct(x.metrics.evidence.value)}, attendance ${fmtPct(x.metrics.attendance.value)})`).join("; ")}.`],
        facts: top.map((x) => fact(x.name, `gap ${fmtPp(x.risk.gapScore)}`, SRC, "Σ pp below target across indicators", x.risk.gapScore)),
      };
    }
  }
}
