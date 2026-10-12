import { validateQuestion } from "./importers";
import type { ParsedQuestion, StudyQuestion } from "./types";

type Content = Pick<ParsedQuestion, "type" | "checkpoint" | "question" | "options" | "correctAnswer" | "explanation" | "topic" | "difficulty" | "source" | "tags" | "image" | "verifyNote">;
export type QuestionUpdate = { id: string; bankId: string; expectedQuestion: string; content: Content };
export type UpdatePlan = { updates: QuestionUpdate[]; issues: string[]; unchanged: number };
const fields = ["type", "checkpoint", "question", "options", "correctAnswer", "explanation", "topic", "difficulty", "source", "tags", "image", "verifyNote"] as const;
const sameContent = (q: Content, c: Content) => fields.every(k => JSON.stringify(q[k] ?? null) === JSON.stringify(c[k] ?? null));

// Only content can change: identities, notes, flags, and study history come from the current bank.
export function planQuestionUpdates(text: string, questions: StudyQuestion[]): UpdatePlan {
  const plan: UpdatePlan = { updates: [], issues: [], unchanged: 0 };
  try {
    const file = JSON.parse(text);
    if (file?.app !== "Dros" || file.kind !== "question-content-update" || file.version !== 1 || !Array.isArray(file.updates) || !file.updates.length) throw Error("Choose a DROS question-content update file.");
    const byId = new Map(questions.map(q => [q.id, q]));
    const seen = new Set<string>();
    for (const [i, entry] of file.updates.entries()) {
      const label = `Question ${i + 1}`;
      if (!entry || typeof entry.id !== "string" || typeof entry.bankId !== "string" || typeof entry.expectedQuestion !== "string" || !entry.content || typeof entry.content !== "object") { plan.issues.push(`${label}: invalid update record.`); continue; }
      if (seen.has(entry.id)) { plan.issues.push(`${label}: duplicate question ID.`); continue; } seen.add(entry.id);
      const existing = byId.get(entry.id);
      if (!existing || existing.bankId !== entry.bankId) { plan.issues.push(`${label}: the original question is not in this bank.`); continue; }
      const raw = entry.content;
      if (!["question", "correctAnswer", "explanation", "topic", "difficulty", "type"].every(k => typeof raw[k] === "string") || !Array.isArray(raw.options) || raw.options.some((o: unknown) => typeof o !== "string") || (raw.tags != null && (!Array.isArray(raw.tags) || raw.tags.some((t: unknown) => typeof t !== "string"))) || ["image", "source", "verifyNote"].some(k => raw[k] != null && typeof raw[k] !== "string") || !["single", "multiple", "numeric", "text"].includes(raw.type) || !["Easy", "Medium", "Hard"].includes(raw.difficulty) || (raw.checkpoint != null && !["fill", "line", "output"].includes(raw.checkpoint))) {
        plan.issues.push(`${label}: invalid question content.`); continue;
      }
      const content = Object.fromEntries(fields.map(k => [k, raw[k] ?? undefined])) as Content;
      const checked = validateQuestion({ ...content, id: entry.id }, entry.id);
      if (checked.status === "error") { plan.issues.push(`${label}: ${checked.issues.join("; ")}`); continue; }
      const normalized = Object.fromEntries(fields.map(k => [k, checked[k] ?? undefined])) as Content;
      if (sameContent(existing, normalized)) { plan.unchanged++; continue; }
      if (existing.question !== entry.expectedQuestion) { plan.issues.push(`${label}: the question was edited since this update was prepared.`); continue; }
      plan.updates.push({ id: entry.id, bankId: entry.bankId, expectedQuestion: entry.expectedQuestion, content: normalized });
    }
  } catch (error) { plan.issues.push(error instanceof Error ? error.message : "Could not read the update file."); }
  return plan;
}
export function applyQuestionUpdates(questions: StudyQuestion[], plan: UpdatePlan): StudyQuestion[] {
  if (plan.issues.length) throw Error("Resolve update issues before applying changes.");
  const byId = new Map(plan.updates.map(u => [u.id, u]));
  for (const update of plan.updates) {
    const q = questions.find(q => q.id === update.id && q.bankId === update.bankId);
    if (!q || q.question !== update.expectedQuestion) throw Error("The bank changed. Check the update file again.");
  }
  return questions.map(q => {
    const update = byId.get(q.id);
    return update ? { ...q, ...update.content } : q;
  });
}
