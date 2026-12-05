import type { GrantBundle } from "@/lib/grants/compute";
import type { ReviewSummary } from "@/lib/services/program";
import { computeMetrics, compareMetrics, filterRecords } from "@/lib/metrics/aggregate";
import { assessMetrics } from "@/lib/metrics/risk";
import { RISK_THRESHOLDS } from "@/lib/config/risk";
import { fmtInt, fmtPct, fmtPp, monthLabel, shortBlock } from "@/lib/format";
import type { MonthKey, NarrativeSection, ReportSourceFact, SchoolRecord } from "@/lib/types";

export interface NarrativeSpec {
  kind: "grant" | "review";
  title: string;
  subtitle: string;
  facts: ReportSourceFact[];
  sectionPlan: { key: string; heading: string; guidance: string }[];
  deterministic: NarrativeSection[];
  allowedEntities: string[];
}

class FactBook {
  facts: ReportSourceFact[] = [];
  add(f: ReportSourceFact): string {
    this.facts.push(f);
    return f.id;
  }
  get(id: string) {
    return this.facts.find((f) => f.id === id);
  }
}

const PBL_SRC = "PBL_School_Response_Data_<Month>_2025.csv";
const FIN_SRC = "01_Grant_Profile_and_Finance.csv";
const PERF_SRC = "02_Grant_Performance_and_Report_Material.csv";
const EV_SRC = "03_Evidence_and_Media_Index.csv";

function thresholdFact(b: FactBook) {
  return b.add({
    id: "T1",
    category: "risk",
    label: "Risk thresholds",
    value: RISK_THRESHOLDS.onTrack,
    display: "On Track ≥ 75%; Behind 60% to < 75%; At Risk 35% to < 60%; Critical < 35%",
    source: "src/lib/config/risk.ts",
    calculation: "Central risk configuration (assignment brief thresholds)",
  });
}

/* ================================ GRANT ================================ */

export function buildGrantSpec(bundle: GrantBundle, records: SchoolRecord[], months: MonthKey[], month: MonthKey): NarrativeSpec {
  const b = new FactBook();
  const { profile, finance, performance, recomputed, evidence } = bundle;
  const m = recomputed.metrics;
  const risk = recomputed.risk;
  const T = thresholdFact(b);

  const P1 = b.add({ id: "P1", category: "profile", label: "Grant", value: profile.grantName, display: `${profile.grantName} (${profile.grantId}), ${profile.donor} — synthetic donor label`, source: `${FIN_SRC} · grant_id=${profile.grantId}`, calculation: "Grant profile fields (identical on every finance row)" });
  const P2 = b.add({ id: "P2", category: "profile", label: "Grant period", value: `${profile.periodStart} to ${profile.periodEnd}`, display: `${profile.periodStart} to ${profile.periodEnd}`, source: FIN_SRC, calculation: "period_start, period_end" });
  const P3 = b.add({ id: "P3", category: "profile", label: "Covered districts", value: profile.coveredDistricts.join("; "), display: `${profile.coveredDistricts.length} districts: ${profile.coveredDistricts.join(", ")}`, source: FIN_SRC, calculation: "covered_districts split on ';'" });
  const P4 = b.add({ id: "P4", category: "profile", label: "Reporting month", value: month, display: monthLabel(month), source: "User selection", calculation: "Selected reporting month" });
  const P5 = performance
    ? b.add({ id: "P5", category: "profile", label: "Report due date and status", value: performance.reportStatus, display: `Due ${performance.reportDueDate}; recorded status “${performance.reportStatus}”`, source: `${PERF_SRC} · row ${performance.source.row}`, calculation: "report_due_date, report_status" })
    : null;

  // Finance
  let F1: string | null = null, F2: string | null = null, F3: string | null = null, F4: string | null = null, F5: string | null = null;
  if (finance) {
    F1 = b.add({ id: "F1", category: "finance", label: "Approved budget", value: finance.approvedBudget, display: `${fmtInt(finance.approvedBudget)} units`, source: `${FIN_SRC} · ${finance.lines.length} budget lines`, calculation: `Σ approved_budget_units over ${finance.lines.length} distinct budget lines, taken once (not summed across months)` });
    F2 = b.add({ id: "F2", category: "finance", label: "Utilized this month", value: finance.monthlyUtilized, display: `${fmtInt(finance.monthlyUtilized)} units`, source: `${FIN_SRC} · rows ${finance.lines.map((l) => l.source.row).join(", ")}`, calculation: "Σ monthly_utilized_units for the month's budget lines" });
    F3 = b.add({ id: "F3", category: "finance", label: "Cumulative utilized", value: finance.cumulativeUtilized, display: `${fmtInt(finance.cumulativeUtilized)} units`, source: `${FIN_SRC} · rows ${finance.lines.map((l) => l.source.row).join(", ")}`, calculation: "Σ cumulative_utilized_units for the month's budget lines (supplied cumulative values)" });
    F4 = b.add({ id: "F4", category: "finance", label: "Cumulative utilization rate", value: finance.cumulativeUtilizationRate, display: fmtPct(finance.cumulativeUtilizationRate), source: "Computed", calculation: `${fmtInt(finance.cumulativeUtilized)} ÷ ${fmtInt(finance.approvedBudget)}` });
    finance.lines.forEach((l, i) =>
      b.add({ id: `FL${i + 1}`, category: "finance", label: `Budget line: ${l.budgetLine}`, value: l.computedRate, display: `${l.budgetLine}: ${fmtInt(l.cumulativeUtilized)} of ${fmtInt(l.approved)} units (${fmtPct(l.computedRate)}); ${fmtInt(l.monthlyUtilized)} this month; note “${l.financeNote}”`, source: `${FIN_SRC} · row ${l.source.row}`, calculation: "cumulative_utilized_units ÷ approved_budget_units" }),
    );
    F5 = b.add({ id: "F5", category: "finance", label: "Finance data-quality flags", value: finance.warnings.length, display: finance.warnings.length ? `${finance.warnings.length} consistency flag(s) on supplied finance rows` : "No finance consistency flags", source: "SikshaPulse finance validation", calculation: "Cumulative chain (previous + monthly) and supplied line-rate checks" });
  }

  // Performance (recomputed from raw PBL data — the system of record)
  const R1 = b.add({ id: "R1", category: "performance", label: "School records in covered districts", value: m.totalSchools, display: fmtInt(m.totalSchools), source: `${PBL_SRC} · ${monthLabel(month)}`, calculation: "Count of school records whose district is a covered district" });
  const R2 = b.add({ id: "R2", category: "performance", label: "Schools that completed PBL", value: m.participatingSchools, display: fmtInt(m.participatingSchools), source: PBL_SRC, calculation: "Count with PBL conducted = Yes" });
  const R3 = b.add({ id: "R3", category: "performance", label: "PBL completion rate", value: m.participation.value, display: fmtPct(m.participation.value), source: "Computed", calculation: `${fmtInt(m.participatingSchools)} ÷ ${fmtInt(m.totalSchools)}` });
  const R4 = b.add({ id: "R4", category: "performance", label: "Schools that submitted evidence", value: m.evidenceSchools, display: fmtInt(m.evidenceSchools), source: PBL_SRC, calculation: "Count with PBL conducted = Yes AND evidence = Yes" });
  const R5 = b.add({ id: "R5", category: "performance", label: "Evidence submission rate (of PBL-conducting schools)", value: m.evidence.value, display: fmtPct(m.evidence.value), source: "Computed", calculation: `${fmtInt(m.evidenceSchools)} ÷ ${fmtInt(m.participatingSchools)}` });
  const R6 = b.add({ id: "R6", category: "performance", label: "Total enrollment (Classes 6–8)", value: m.totalEnrollment, display: fmtInt(m.totalEnrollment), source: PBL_SRC, calculation: "Σ class 6–8 enrollment" });
  const R7 = b.add({ id: "R7", category: "performance", label: "Total PBL session attendance", value: m.totalAttendance, display: fmtInt(m.totalAttendance), source: PBL_SRC, calculation: "Σ six Science/Math session attendance columns" });
  const R8 = b.add({ id: "R8", category: "performance", label: "Attendance rate", value: m.attendance.value, display: fmtPct(m.attendance.value), source: "Computed", calculation: `${fmtInt(m.totalAttendance)} ÷ (2 × ${fmtInt(m.totalEnrollment)})` });
  const rq = bundle.recomputed;
  const Q1 = rq.outliers.length
    ? b.add({
        id: "Q1",
        category: "performance",
        label: "Attendance rate excluding enrollment-outlier school(s)",
        value: rq.attendanceExcludingOutliers?.value ?? null,
        display: `${fmtPct(rq.attendanceExcludingOutliers?.value ?? null)} excluding ${rq.outliers.map((o) => `${o.schoolCode} (Class ${o.grade} enrollment ${fmtInt(o.enrollment)}, median ${fmtInt(o.median)})`).join("; ")}`,
        source: "SikshaPulse data-quality check",
        calculation: "Class enrollment above 20× the program median for that class is flagged; rate recomputed without the flagged school(s)",
      })
    : null;
  const S1 = b.add({ id: "S1", category: "risk", label: "Overall risk status (SikshaPulse engine)", value: risk.overallStatus, display: risk.overallStatus, source: "Risk engine", calculation: "Worst status across completion, evidence and attendance indicators" });
  const indIds = risk.indicators.map((ind, i) =>
    b.add({ id: `S${i + 2}`, category: "risk", label: `${ind.label} status`, value: ind.status, display: `${ind.label}: ${ind.status} (${fmtPct(ind.value)}, ${ind.gapToTarget ? `${fmtPp(ind.gapToTarget)} below target` : "at/above target"})`, source: "Risk engine", calculation: ind.explanation }),
  );
  const S5 = performance
    ? b.add({ id: "S5", category: "risk", label: "Risk status recorded in grant file", value: performance.riskStatus, display: performance.riskStatus, source: `${PERF_SRC} · row ${performance.source.row}`, calculation: "Supplied risk_status (aligns with attendance-rate band)" })
    : null;
  const S6 = performance
    ? b.add({ id: "S6", category: "risk", label: "Supplied evidence rate (all sampled schools basis)", value: performance.evidenceSubmissionRate, display: fmtPct(performance.evidenceSubmissionRate), source: `${PERF_SRC} · row ${performance.source.row}`, calculation: `${fmtInt(performance.schoolsWithEvidence)} ÷ ${fmtInt(performance.sampledSchoolRecords)} — differs in denominator from R5` })
    : null;

  // Month-over-month
  const i = months.indexOf(month);
  let C1: string | null = null;
  if (i > 0) {
    const pm = months[i - 1];
    const prevRecs = filterRecords(records, { month: pm }).filter((r) => profile.coveredDistricts.includes(r.district));
    const prev = computeMetrics(prevRecs, pm);
    const cmp = compareMetrics(m, prev);
    C1 = b.add({
      id: "C1",
      category: "comparison",
      label: `Change vs ${monthLabel(pm, true)}`,
      value: cmp.attendance.absoluteChange,
      display: `Completion ${fmtPp(cmp.participation.absoluteChange, 1, true)}, evidence ${fmtPp(cmp.evidence.absoluteChange, 1, true)}, attendance ${fmtPp(cmp.attendance.absoluteChange, 1, true)} (percentage points)`,
      source: PBL_SRC,
      calculation: `${monthLabel(month, true)} rate − ${monthLabel(pm, true)} rate, same covered districts`,
    });
  }

  // Milestones
  const msIds = (performance?.milestones ?? []).map((ms, k) =>
    b.add({ id: `M${k + 1}`, category: "milestone", label: `Milestone: ${ms.name}`, value: ms.status, display: `${ms.name}: ${ms.status} (owner: ${ms.owner})`, source: `${PERF_SRC} · row ${performance!.source.row} · milestone_summary`, calculation: "Parsed from milestone_summary as supplied" }),
  );

  // Evidence
  const evIds = evidence.thisMonth.map((e) =>
    b.add({ id: `E-${e.recordId}`, category: "evidence", label: `${e.title} (${e.recordId})`, value: e.relativePath, display: `${e.recordId} · ${e.recordType} · ${e.district} · ${e.relativePath} — ${e.usageNote}`, source: `${EV_SRC} · row ${e.source.row}`, calculation: "Linked by grant_id and reporting_month" }),
  );

  const f = (id: string | null) => (id ? b.get(id)!.display : "not available");
  const ids = (...x: (string | null)[]) => x.filter(Boolean) as string[];
  const worstInds = risk.indicators.filter((x) => x.status !== "On Track" && x.status !== "No Data");

  const deterministic: NarrativeSection[] = [
    { key: "overview", heading: "Grant overview", paragraphs: [{ text: `${f(P1)} covers ${f(P3)}. All grant, donor and geography labels are synthetic assessment data.`, factIds: ids(P1, P3) }] },
    { key: "period", heading: "Reporting period", paragraphs: [{ text: `This section reports on ${f(P4)} within the grant period ${f(P2)}.${P5 ? ` ${f(P5)}.` : ""}`, factIds: ids(P4, P2, P5) }] },
    {
      key: "finance",
      heading: "Financial utilization",
      paragraphs: finance
        ? [
            { text: `Against an approved budget of ${f(F1)}, ${f(F2)} were utilized this month, bringing cumulative utilization to ${f(F3)} (${f(F4)} of the approved budget).`, factIds: ids(F1, F2, F3, F4) },
            { text: finance.warnings.length ? `${f(F5)}; line-level rates in this report are recomputed as cumulative ÷ approved rather than taken from the supplied rate column.` : `${f(F5)}.`, factIds: ids(F5) },
          ]
        : [{ text: "No finance rows are available for this grant and month.", factIds: ids(P4) }],
    },
    { key: "outcomes", heading: "PBL outcomes", paragraphs: [{ text: `Across ${f(R1)} school records in the covered districts, ${f(R2)} schools completed a PBL project, a completion rate of ${f(R3)}.${C1 ? ` Month-over-month: ${f(C1)}.` : ""}`, factIds: ids(R1, R2, R3, C1) }] },
    {
      key: "evidence_submission",
      heading: "Evidence submission",
      paragraphs: [
        { text: `${f(R4)} of the schools that completed PBL submitted evidence, an evidence submission rate of ${f(R5)}.`, factIds: ids(R4, R5) },
        ...(S6 ? [{ text: `The grant file reports ${f(S6)}, dividing by all sampled schools; this report uses PBL-conducting schools as the denominator.`, factIds: ids(S6, R5) }] : []),
      ],
    },
    {
      key: "attendance",
      heading: "Attendance",
      paragraphs: [
        { text: `Average PBL session attendance totalled ${f(R7)} against an enrollment of ${f(R6)} students across the Science and Math sessions, an attendance rate of ${f(R8)}.`, factIds: ids(R7, R6, R8) },
        ...(Q1 ? [{ text: `Data-quality flag: the reported enrollment includes an extreme class-enrollment value; the attendance rate is ${f(Q1)}. The enrollment figure should be verified before the attendance rate is relied on.`, factIds: ids(Q1, R8) }] : []),
      ],
    },
    {
      key: "milestones",
      heading: "Milestones",
      paragraphs: msIds.length
        ? [{ text: `Recorded milestone status: ${msIds.map((x) => f(x)).join("; ")}.`, factIds: msIds }]
        : [{ text: "No milestone information is recorded for this grant and month.", factIds: ids(P4) }],
    },
    {
      key: "risks",
      heading: "Key risks",
      paragraphs: [
        {
          text: `Overall status is ${f(S1)} under thresholds of ${f(T)}. ${worstInds.length ? `Indicators below target: ${worstInds.map((x) => `${x.label.toLowerCase()} ${fmtPct(x.value)} (${x.status})`).join(", ")}.` : "All indicators meet the target."}${S5 ? ` The grant file records the status as ${f(S5)}.` : ""}`,
          factIds: ids(S1, T, ...indIds, S5),
        },
      ],
    },
    {
      key: "evidence_refs",
      heading: "Evidence references",
      paragraphs: evIds.length
        ? [{ text: `Linked evidence for ${f(P4)}: ${evIds.map((x) => b.get(x)!.label).join("; ")}. These are synthetic assessment assets — not real field photographs or media publications — and are cited as illustrative records only.`, factIds: evIds }]
        : [{ text: `No evidence or media assets are indexed for this grant in ${f(P4)}.`, factIds: ids(P4) }],
    },
    {
      key: "next_steps",
      heading: "Recommended next steps",
      paragraphs: worstInds.length
        ? worstInds.map((x) => ({ text: `${x.label} (${fmtPct(x.value)}, ${x.status}): ${x.followUp}`, factIds: ids(indIds[risk.indicators.indexOf(x)]) }))
        : [{ text: "All indicators are On Track; maintain current monitoring cadence.", factIds: ids(S1) }],
    },
  ];

  return {
    kind: "grant",
    title: `${profile.grantName} — ${monthLabel(month)} report section`,
    subtitle: `${profile.grantId} · ${profile.donor} (synthetic) · ${profile.coveredDistricts.join(", ")}`,
    facts: b.facts,
    sectionPlan: deterministic.map((s) => ({ key: s.key, heading: s.heading, guidance: GRANT_GUIDANCE[s.key] ?? "" })),
    deterministic,
    allowedEntities: [...profile.coveredDistricts, profile.donor, profile.grantId, profile.grantName, ...evidence.thisMonth.map((e) => e.recordId), ...evidence.thisMonth.map((e) => e.relativePath), "District Group"],
  };
}

const GRANT_GUIDANCE: Record<string, string> = {
  overview: "Name the grant, synthetic donor label and covered districts.",
  period: "State the reporting month, grant period and recorded report status.",
  finance: "Approved budget, monthly and cumulative utilization, utilization rate; mention data-quality flags if any.",
  outcomes: "PBL completion counts and rate; month-over-month movement in percentage points without causal claims.",
  evidence_submission: "Evidence count and rate; explain the denominator difference with the supplied rate if present.",
  attendance: "Attendance totals and rate.",
  milestones: "Only the recorded milestones and their statuses/owners. Do not add milestones.",
  risks: "Overall and indicator risk statuses with thresholds.",
  evidence_refs: "List linked evidence record IDs; state clearly that they are synthetic assets, not real photographs or media.",
  next_steps: "Follow-ups only for indicators below target, based on the supplied follow-up text.",
};

/* ================================ REVIEW ================================ */

export function buildReviewSpec(summary: ReviewSummary): NarrativeSpec {
  const b = new FactBook();
  const { view, sections } = summary;
  const m = view.metrics;
  const c = view.comparison;
  const T = thresholdFact(b);
  const scope = view.scopeLabel;
  const O1 = b.add({ id: "O1", category: "program", label: "Scope", value: scope, display: scope, source: "User selection", calculation: "Reporting month and geography filter" });
  const O2 = b.add({ id: "O2", category: "program", label: "Schools responding", value: m.totalSchools, display: fmtInt(m.totalSchools), source: PBL_SRC, calculation: "Distinct school codes in scope" });
  const O3 = b.add({ id: "O3", category: "program", label: "Schools that conducted PBL", value: m.participatingSchools, display: fmtInt(m.participatingSchools), source: PBL_SRC, calculation: "PBL conducted = Yes" });
  const O4 = b.add({ id: "O4", category: "program", label: "Participation rate", value: m.participation.value, display: fmtPct(m.participation.value), source: "Computed", calculation: `${fmtInt(m.participatingSchools)} ÷ ${fmtInt(m.totalSchools)}` });
  const O5 = b.add({ id: "O5", category: "program", label: "Evidence submission rate", value: m.evidence.value, display: fmtPct(m.evidence.value), source: "Computed", calculation: `${fmtInt(m.evidenceSchools)} ÷ ${fmtInt(m.participatingSchools)}` });
  const O6 = b.add({ id: "O6", category: "program", label: "Attendance rate", value: m.attendance.value, display: fmtPct(m.attendance.value), source: "Computed", calculation: `${fmtInt(m.totalAttendance)} ÷ ${fmtInt(m.attendanceSeatSessions)} seat-sessions` });
  const O7 = b.add({ id: "O7", category: "risk", label: "Overall status", value: view.risk.overallStatus, display: view.risk.overallStatus, source: "Risk engine", calculation: view.risk.explanation });
  const O8 = b.add({ id: "O8", category: "program", label: "Schools without evidence after PBL", value: m.participatingSchools - m.evidenceSchools, display: fmtInt(m.participatingSchools - m.evidenceSchools), source: PBL_SRC, calculation: "PBL conducted = Yes AND evidence = No" });
  const momIds = view.previousMonth
    ? (["participation", "evidence", "attendance"] as const).map((k, i) =>
        b.add({ id: `C${i + 1}`, category: "comparison", label: `${k} change vs ${monthLabel(view.previousMonth!, true)}`, value: c[k].absoluteChange, display: `${fmtPct(c[k].previous)} → ${fmtPct(c[k].current)} (${fmtPp(c[k].absoluteChange, 1, true)}; relative ${c[k].relativeChange === null ? "n/a" : `${c[k].relativeChange! > 0 ? "+" : ""}${c[k].relativeChange!.toFixed(1)}%`})`, source: PBL_SRC, calculation: "Current rate − previous rate (pp); relative = change ÷ previous" }),
      )
    : [];
  const D_SHOWN = 8, B_SHOWN = 6;
  const DN = sections.criticalDistricts.length
    ? b.add({ id: "DN", category: "risk", label: "Districts At Risk or Critical", value: sections.criticalDistricts.length, display: `${sections.criticalDistricts.length} district(s) At Risk or Critical${sections.criticalDistricts.length > D_SHOWN ? `; the ${D_SHOWN} highest-priority are listed` : ""}`, source: "Risk engine", calculation: "Count of districts whose worst indicator is At Risk or Critical, ranked by priority, gap score, school count" })
    : null;
  const BN = sections.criticalBlocks.length
    ? b.add({ id: "BN", category: "risk", label: "Critical blocks", value: sections.criticalBlocks.length, display: `${sections.criticalBlocks.length} Critical block(s)${sections.criticalBlocks.length > B_SHOWN ? `; the ${B_SHOWN} highest-priority are listed` : ""}`, source: "Risk engine", calculation: "Count of blocks whose worst indicator is Critical, ranked by gap score then school count" })
    : null;
  const dIds = sections.criticalDistricts.slice(0, D_SHOWN).map((d, i) =>
    b.add({ id: `D${i + 1}`, category: "risk", label: d.name, value: d.status, display: `${d.name}: ${d.status} (${d.priority}), ${d.schools} schools — participation ${fmtPct(d.participation)}, evidence ${fmtPct(d.evidence)}, attendance ${fmtPct(d.attendance)}`, source: "Risk engine", calculation: d.explanation }),
  );
  const bIds = sections.criticalBlocks.slice(0, B_SHOWN).map((x, i) =>
    b.add({ id: `B${i + 1}`, category: "risk", label: x.name, value: x.status, display: `${x.district} › ${shortBlock(x.name)}: ${x.status}, ${x.schools} schools — attendance ${fmtPct(x.attendance)}, participation ${fmtPct(x.participation)}`, source: "Risk engine", calculation: x.explanation }),
  );
  const aIds = sections.actions.map((a, i) =>
    b.add({ id: `A${i + 1}`, category: "program", label: a.title, value: a.priority, display: `${a.title} — ${a.target}; ${a.supportingMetric}; proposed owner ${a.proposedOwner}, proposed due ${a.proposedDueDate}`, source: "Recommended action engine", calculation: a.reason }),
  );
  const f = (id: string) => b.get(id)!.display;

  const deterministic: NarrativeSection[] = [
    { key: "executive_overview", heading: "Executive overview", paragraphs: [{ text: `${f(O1)}: ${f(O3)} of ${f(O2)} schools conducted PBL (${f(O4)}). Evidence submission among those schools was ${f(O5)} and attendance was ${f(O6)}. Overall status is ${f(O7)}.`, factIds: [O1, O3, O2, O4, O5, O6, O7] }] },
    {
      key: "changes",
      heading: "Month-over-month changes",
      paragraphs: momIds.length
        ? [{ text: `Participation ${f(momIds[0])}; evidence ${f(momIds[1])}; attendance ${f(momIds[2])}. These are descriptive movements and do not by themselves establish cause.`, factIds: momIds }]
        : [{ text: "This is the first reporting month in the dataset; no comparison is available.", factIds: [O1] }],
    },
    {
      key: "gaps",
      heading: "Major gaps and priority indicators",
      paragraphs: [{ text: `Against thresholds of ${f(T)}, the overall status is ${f(O7)}. ${f(O8)} schools conducted PBL without submitting evidence.`, factIds: [T, O7, O8] }],
    },
    {
      key: "critical_geographies",
      heading: "Critical and at-risk geographies",
      paragraphs: [
        dIds.length && DN ? { text: `${f(DN)}: ${dIds.map(f).join("; ")}.`, factIds: [DN, ...dIds] } : { text: "No district is At Risk or Critical in this scope.", factIds: [T, O7] },
        ...(bIds.length && BN ? [{ text: `${f(BN)}: ${bIds.map(f).join("; ")}.`, factIds: [BN, ...bIds] }] : []),
      ],
    },
    {
      key: "next_actions",
      heading: "Suggested next actions (proposed)",
      paragraphs: aIds.length ? aIds.map((id) => ({ text: `${f(id)}. Owner, due date and status are application-generated proposals, not commitments.`, factIds: [id] })) : [{ text: "No actions proposed: all indicators are On Track.", factIds: [T, O7] }],
    },
  ];

  return {
    kind: "review",
    title: `Monthly program review — ${scope}`,
    subtitle: "Prepared from deterministic program metrics",
    facts: b.facts,
    sectionPlan: deterministic.map((s) => ({ key: s.key, heading: s.heading, guidance: "" })),
    deterministic,
    allowedEntities: [...new Set([...view.options.districts, ...view.districts.map((d) => d.name), ...view.blocks.map((x) => x.name), ...view.blocks.map((x) => shortBlock(x.name))])],
  };
}

export function buildProgramFactsForAssistant(records: SchoolRecord[], month: MonthKey) {
  const m = computeMetrics(filterRecords(records, { month }), month);
  return { metrics: m, risk: assessMetrics(m) };
}
