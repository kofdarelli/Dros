import { useMemo, useState } from "react";
import { planQuestionUpdates } from "./questionUpdates";
import type { StudyQuestion } from "./types";

export function QuestionBankUpdate({ questions, onApply }: { questions: StudyQuestion[]; onApply: (text: string) => Promise<string> }) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const plan = useMemo(() => text ? planQuestionUpdates(text, questions) : undefined, [text, questions]);
  return <section className="panel question-bank-update">
    <p className="section-label">Question updates</p><h2>Improve an existing bank</h2>
    <p>Update prompts, answers, and checkpoint layouts while keeping your notes and study progress. A backup is saved before applying changes.</p>
    <label>Question update file<input aria-label="Question update file" type="file" accept=".json,application/json" disabled={busy} onChange={async event => {
      const file = event.target.files?.[0]; if (!file) return;
      try { setText(await file.text()); setMessage(""); } catch { setMessage("Could not read that file."); }
    }} /></label>
    {plan && <><p role="status">{plan.issues.length ? `${plan.issues.length} issue(s) to fix.` : `${plan.updates.length} questions ready to update. ${plan.unchanged} already current.`}</p>
      {plan.updates.length > 0 && !plan.issues.length && <p>{plan.updates.filter(u => u.content.checkpoint).length} code checkpoints · {plan.updates.filter(u => u.content.type === "multiple").length} select-all questions · {plan.updates.filter(u => u.content.type === "numeric").length} numeric questions</p>}
      {plan.issues.slice(0, 5).map((issue, i) => <p className="verify-note" key={i}>{issue}</p>)}
      <button className="button primary" disabled={busy || !!plan.issues.length || !plan.updates.length} onClick={async () => {
        setBusy(true); try { setMessage(await onApply(text)); } catch (error) { setMessage(error instanceof Error ? error.message : "Update failed."); } finally { setBusy(false); }
      }}>{busy ? "Saving updates…" : "Apply question updates"}</button></>}
    {message && <p role="status">{message}</p>}
  </section>;
}
