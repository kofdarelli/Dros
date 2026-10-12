import type { ParsedQuestion } from "./types";
import { splitQuestionContent } from "./questionLayout";

// SECTION: Declarative code checkpoints
// A checkpoint is still a normal text/numeric question, with a focused response surface.
export type CheckpointMode = "fill" | "line" | "output";
export const checkpointLabels: Record<CheckpointMode, string> = { fill: "Fill the missing statement", line: "Identify the faulty line", output: "Predict the output" };
export function readCheckpoint(value: unknown): CheckpointMode | undefined {
  return value === "fill" || value === "line" || value === "output" ? value : undefined;
}
export function checkpointCode(question: Pick<ParsedQuestion, "question">) {
  return splitQuestionContent(question.question).filter(block => block.kind === "code");
}
export function checkpointIssues(question: Pick<ParsedQuestion, "checkpoint" | "question" | "type" | "correctAnswer">) {
  if (!question.checkpoint) return [];
  if (!readCheckpoint(question.checkpoint)) return ["Unknown code checkpoint mode"];
  const blocks = checkpointCode(question);
  const issues: string[] = [];
  if (blocks.length !== 1) issues.push("A code checkpoint needs exactly one code block");
  if (question.checkpoint === "fill" && (blocks[0]?.text.match(/_{3,}/g)?.length ?? 0) !== 1) issues.push("Use one ___ placeholder for the missing statement");
  if (question.checkpoint === "line") {
    const answer = Number(question.correctAnswer);
    if (question.type !== "numeric" || !Number.isInteger(answer) || answer < 1 || answer > (blocks[0]?.text.split("\n").length ?? 0)) issues.push("Faulty-line answer must be a valid line number");
  } else if (question.type !== "text") issues.push("Statement and output checkpoints need a text answer");
  return issues;
}
// Ignore formatting outside quoted literals, while keeping C identifiers and strings case-sensitive.
export function normalizeStatement(value: string) {
  // Tokens keep identifier boundaries and multi-character operators meaningful.
  return (value.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_]\w*|\d+(?:\.\d+)?|>>=|<<=|->|\+\+|--|==|!=|<=|>=|&&|\|\||<<|>>|[+*\/%&|^!-]=|[^\s]/g) ?? []).join("\u0000");
}
export function normalizeOutput(value: string) { return value.replace(/\r\n?/g, "\n").replace(/\n$/, ""); }

export type ProcessNode = { id: string; parent?: string; depth: number };
export type TraceStep = { title: string; detail: string; nodes: ProcessNode[]; printed?: { text: string; count: number } };
export type RRProcess = { id: string; arrival: number; burst: number };
export type RRSlice = { id: string; start: number; end: number };
export type LearningModel = { kind: "fork" | "exec-wait"; title: string; steps: TraceStep[]; note: string } | { kind: "pipe"; title: string; redirected: boolean } | { kind: "rr"; title: string; slices: RRSlice[]; processes: (RRProcess & { finish: number; waiting: number })[]; quantum: number };

// SECTION: Bounded scheduling model
// Arrivals are queued before a just-expired process is requeued, including arrivals at quantum boundaries.
export function roundRobin(processes: RRProcess[], quantum: number): Extract<LearningModel, { kind: "rr" }> | undefined {
  if (!processes.length || processes.length > 12 || !Number.isInteger(quantum) || quantum < 1 || quantum > 100 || new Set(processes.map(p => p.id)).size !== processes.length || processes.some(p => !Number.isInteger(p.arrival) || p.arrival < 0 || p.arrival > 1000 || !Number.isInteger(p.burst) || p.burst < 1 || p.burst > 100)) return;
  const sorted = processes.map((p, index) => ({ ...p, index, remaining: p.burst })).sort((a, b) => a.arrival - b.arrival || a.index - b.index);
  const ready: typeof sorted = [], slices: RRSlice[] = [], finish = new Map<string, number>();
  let time = 0, next = 0;
  while (finish.size < sorted.length) {
    if (!ready.length && next < sorted.length) time = Math.max(time, sorted[next].arrival);
    while (next < sorted.length && sorted[next].arrival <= time) ready.push(sorted[next++]);
    const current = ready.shift();
    if (!current) break;
    const end = time + Math.min(quantum, current.remaining);
    slices.push({ id: current.id, start: time, end }); current.remaining -= end - time; time = end;
    while (next < sorted.length && sorted[next].arrival <= time) ready.push(sorted[next++]);
    if (current.remaining) ready.push(current); else finish.set(current.id, time);
  }
  return { kind: "rr", title: "Round Robin timeline", quantum, slices, processes: processes.map(p => ({ ...p, finish: finish.get(p.id)!, waiting: finish.get(p.id)! - p.arrival - p.burst })) };
}

// SECTION: Conservative inference from existing question banks
// No imported code is executed. Only these recognized models receive a visual explanation.
export function learningModel(question: Pick<ParsedQuestion, "question">): LearningModel | undefined {
  const text = question.question.normalize("NFKC");
  if (/\bRR\b|round robin/i.test(text)) {
    const matches = [...text.matchAll(/\b(P\d+)\s*=\s*\(\s*(\d+)\s*,\s*(\d+)\s*\)/g)];
    const q = text.match(/(?:quantum\s*(?:(?:of|is|=|:)\s*)?|q\s*=\s*)(\d+)/i);
    if (matches.length && q) return roundRobin(matches.map(m => ({ id: m[1], arrival: Number(m[2]), burst: Number(m[3]) })), Number(q[1]));
    if (/four processes/i.test(text) && /(?:four|4) (?:time )?units/i.test(text) && /unity|q\s*=\s*1|quantum (?:of )?(?:one|1)/i.test(text)) return roundRobin([1, 2, 3, 4].map(i => ({ id: `P${i}`, arrival: 0, burst: 4 })), 1);
  }
  const code = checkpointCode(question).map(block => block.text).join("\n");
  if (!code) return;
  const executable = code.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const structure = executable.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "\"\"");
  if (/\bpipe\s*\(/.test(structure)) return { kind: "pipe", title: "How the pipe connects processes", redirected: /\bdup2\s*\(/.test(structure) };
  if ((structure.match(/\bfork\s*\(/g)?.length ?? 0) === 1 && /if\s*\(\s*[^)]*(?:==\s*0|!)/.test(structure) && /\bexec(?:l|v|lp|vp|ve)?\s*\(/.test(structure) && /\bwait(?:pid)?\s*\(/.test(structure)) {
    const nodes: ProcessNode[] = [{ id: "Parent", depth: 0 }, { id: "Child", parent: "Parent", depth: 1 }];
    return { kind: "exec-wait", title: "fork, exec, and wait", steps: [
      { title: "Create the child", detail: "fork() returns a child PID in the parent and 0 in the child. Both can now run.", nodes },
      { title: "Replace the child’s program", detail: "If the child calls exec successfully, exec replaces its process image. Its PID stays the same; statements after that exec call do not run.", nodes },
      { title: "Wait for termination", detail: "A process calling wait blocks if the eligible child has not yet terminated. An already-terminated child can be reaped immediately.", nodes },
      { title: "Resume the caller", detail: "After child termination, wait returns and its caller can execute the following statements.", nodes },
    ], note: "This illustrates the common child-exec pattern. Check which branch calls exec and wait in the supplied program. Parent/child prints before wait can interleave; a successful exec never returns." };
  }
  if (!/\bfork\s*\(/.test(structure) || /\b(?:if|for|while|switch|exec\w*|exit|wait\w*)\s*\(|&&|\|\||\?|\bgoto\b/.test(structure)) return;
  // Accept a main body consisting only of fork(), constant printf(), return, and braces.
  const body = executable.slice(executable.indexOf("{" ) + 1, executable.lastIndexOf("}"));
  if (!/\bmain\s*\([^)]*\)\s*\{/.test(structure) || /\}\s*[^;\s]/.test(structure)) return;
  const statements = body.split(/\n/).map(line => line.trim()).filter(Boolean);
  if (statements.some(line => !/^(?:fork\s*\(\s*\)\s*;|printf\s*\(\s*"(?:\\.|[^"\\])*"\s*\)\s*;|return\s+\d+\s*;|[{}])$/.test(line))) return;
  const returnIndex = statements.findIndex(line => /^return\b/.test(line));
  if (returnIndex >= 0 && statements.slice(returnIndex + 1).some(line => line !== "}")) return;
  let nodes: ProcessNode[] = [{ id: "P0", depth: 0 }], nextId = 1;
  const steps: TraceStep[] = [{ title: "Start", detail: "One initial process enters main().", nodes: [...nodes] }];
  for (const statement of statements) {
    if (/^fork\b/.test(statement)) {
      if (nodes.length >= 16) return;
      const children = nodes.map(parent => ({ id: `P${nextId++}`, parent: parent.id, depth: parent.depth + 1 }));
      nodes = [...nodes, ...children];
      steps.push({ title: `fork(): ${nodes.length} processes`, detail: "Each running process creates one child. Successful fork calls double the live process count.", nodes: [...nodes] });
    } else if (/^printf\b/.test(statement)) {
      const literal = statement.match(/"((?:\\.|[^"\\])*)"/)![1];
      if (/%/.test(literal)) return;
      const printed = literal.replace(/\\(?:n|012)/g, "\n").replace(/\\t/g, "\t").replace(/\\"/g, '"');
      steps.push({ title: `Print from ${nodes.length} processes`, detail: `${nodes.length} processes reach this printf statement.`, nodes: [...nodes], printed: { text: printed, count: nodes.length } });
    }
  }
  return { kind: "fork", title: "Follow the process tree", steps, note: "Assumes every fork succeeds and print events are observed separately, as in the quiz’s model. Buffered stdio can duplicate pending output across fork. P labels are illustrative, not operating-system PIDs." };
}
