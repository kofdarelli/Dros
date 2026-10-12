import { checkpointLabels } from "./codeLearning";
import { QuestionContent, AnswerContent } from "./QuestionContent";
import { hasCodeContent } from "./questionLayout";
import { useEffect, useState } from "react";
import { formatCorrectAnswer, isCorrectOption, questionType, typeLabel } from "./answers";
import { csvTemplate, promptTemplates, type PromptTemplateId } from "./data";
import { parseImport } from "./importers";
import { readLocal, writeLocal, useSpotlight } from "./onboarding";
import type { CourseProject, ImportRow, QuestionBank } from "./types";

type Draft = { step: number; text: string; file: string; name: string; bankId: string; added: number; prompt?: PromptTemplateId };
const draftKey = "dros:question-setup:v1";
const emptyDraft: Draft = { step: 0, text: "", file: "", name: "", bankId: "", added: 0 };
const sampleQuestions = `${csvTemplate}
Which organelle contains most of a human cell's DNA?,Ribosome,Nucleus,Cell membrane,Lysosome,B,The nucleus houses most genetic material in human cells.,Cell biology,Easy
What is the main role of ribosomes?,Store energy,Transport oxygen,Build proteins,Copy DNA,C,Ribosomes assemble amino acids into proteins.,Cell biology,Easy`;
const steps = ["Prepare", "Choose a bank", "Add questions", "Check & save", "Practice"];
const tips = [
  ["01 · Copy your prompt", "Click Copy prompt. Paste it with your notes into your preferred AI tool, then return with the CSV. Dros does not generate questions itself."],
  ["02 · Make it yours", "Give your bank a name and create it, or choose an existing bank. A bank is a collection of questions; courses are optional folders."],
  ["03 · Bring your questions", "Paste the result or choose a file, then validate it. No material ready? Load the labeled sample to learn the same steps."],
  ["04 · Check before saving", "Review the questions and explanations. Fix any errors before saving. Then click Save questions to add them to your bank."],
  ["05 · Try your first question", "Your questions are saved. Start practice, choose an answer, and read its explanation."],
];

// Pasted text has no file name. A CSV header or JSON array wins before the GIFT check, because code in
// CSV questions (int main() { x = 1; }) also contains braces and "=".
function guessPastedFormat(text: string) {
  const firstLine = text.trimStart().split(/\r?\n/, 1)[0].toLowerCase();
  if (firstLine.includes("correct_answer") || /^question\s*,/.test(firstLine)) return "questions.csv";
  if (text.trimStart().startsWith("[")) return "questions.json";
  return /::.*::|\{[\s\S]*[=~]/.test(text) ? "questions.gift" : "questions.txt";
}

// SECTION: One continuous prepare-to-practice workflow
// Drafts survive navigation/reloads; imports become real data only after an explicit save.
export function QuestionSetup(props: {
  banks: QuestionBank[]; projects: CourseProject[]; guided: boolean; onPause: () => void;
  onCreate: (name: string, projectId: string) => string;
  onSave: (bankId: string, rows: ImportRow[]) => number;
  onStudy: (bankId: string) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => {
    const saved = readLocal<Draft>(draftKey, emptyDraft);
    return saved && typeof saved.text === "string" && Number.isInteger(saved.step) && saved.step >= 0 && saved.step < 5 ? saved : emptyDraft;
  });
  const [projectId, setProjectId] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const patch = (values: Partial<Draft>) => setDraft(current => ({ ...current, ...values }));
  useEffect(() => writeLocal(draftKey, draft), [draft]);
  const rows = draft.step === 3 ? parseImport(draft.file || guessPastedFormat(draft.text), draft.text) : [];
  const errors = rows.filter(row => row.status === "error").length;
  const warnings = rows.filter(row => row.status === "warning").length;
  const bank = props.banks.find(item => item.id === draft.bankId);
  useSpotlight(props.guided, "#setup-action", tips[draft.step][0], tips[draft.step][1], props.onPause);
  const go = (step: number) => { patch({ step }); setMessage(""); };
  const prompt = promptTemplates.find(item => item.id === draft.prompt) ?? promptTemplates[0];
  const copy = async () => {
    try { await navigator.clipboard.writeText(prompt.text); go(1); }
    catch { setMessage("Clipboard access was blocked. Select and copy the prompt below, then confirm you copied it."); }
  };
  const loadFile = async (file?: File) => {
    if (!file) return;
    if (!/\.(csv|txt|json|gift)$/i.test(file.name)) { setMessage("Choose a CSV, TXT, JSON, or GIFT file."); return; }
    setBusy(true);
    try { patch({ text: await file.text(), file: file.name }); setMessage(`${file.name} is ready to check.`); }
    catch { setMessage("Could not read that file. Please try again."); }
    finally { setBusy(false); }
  };
  return <div className="setup-page">
    <div className="setup-heading"><p className="section-label">From notes to knowledge</p><h2>A little setup. A lot of learning.</h2><p>One place to prepare questions, save them, and start practicing.</p></div>
    <ol className="setup-steps" aria-label="Question setup progress">{steps.map((label, index) => <li key={label} aria-current={index === draft.step ? "step" : undefined} className={index < draft.step ? "done" : ""}><span>{index < draft.step ? "✓" : index + 1}</span>{label}</li>)}</ol>
    <section className="panel setup-card">
      <p className="section-label">Step {draft.step + 1} of 5</p>
      {draft.step === 0 && <>
        <h2>Start with your learning material</h2><p>Use this prompt with your notes in an AI tool of your choice. Bring the CSV response back here. Already have questions? You can import them directly.</p>
        <fieldset className="setup-prompt-choice"><legend>Which prompt?</legend>{promptTemplates.map(item => <label key={item.id} className={item.id === prompt.id ? "selected" : ""}><input type="radio" name="setup-prompt" checked={item.id === prompt.id} onChange={() => patch({ prompt: item.id })} /><span><strong>{item.label}</strong><small>{item.description}</small></span></label>)}</fieldset>
        <div id="setup-action" className="setup-action"><button className="button primary" onClick={copy}>Copy prompt <span aria-hidden="true">↗</span></button>
          {!props.guided && <button className="button secondary" onClick={() => go(1)}>I already have questions</button>}
          {message && <><p role="status">{message}</p><textarea readOnly aria-label="Prompt to copy manually" value={prompt.text} onFocus={event => event.target.select()} /><button className="button secondary" onClick={() => go(1)}>I copied the prompt manually</button></>}
        </div>
        <details className="setup-details"><summary>Read the prompt</summary><pre>{prompt.text}</pre></details>
        <p className="setup-note">You’ll check the questions before saving. AI answers can need corrections.</p>
      </>}
      {draft.step === 1 && <>
        <h2>Give your questions a home</h2><p>A question bank keeps one subject or set of notes together. You can organize banks into courses later.</p>
        <div id="setup-action" className="setup-action">
          <form onSubmit={event => { event.preventDefault(); const id = props.onCreate(draft.name.trim(), projectId); if (id) { patch({ bankId: id, step: 2 }); setMessage(""); } }}>
            <label>Bank name<input required maxLength={100} placeholder="e.g. Biology · Cell structure" value={draft.name} onChange={event => patch({ name: event.target.value })} /></label>
            {!!props.projects.length && <details className="setup-details"><summary>Organize into a course (optional)</summary><label>Course<select value={projectId} onChange={event => setProjectId(event.target.value)}><option value="">My study banks</option>{props.projects.map(project => <option key={project.id} value={project.id}>{project.name}</option>)}</select></label></details>}
            <button className="button primary" disabled={!draft.name.trim()}>Create bank & continue</button>
          </form>
          {!!props.banks.length && <label>Or use an existing bank<select aria-label="Existing bank" value="" onChange={event => { if (event.target.value) patch({ bankId: event.target.value, step: 2 }); }}><option value="">Choose a bank…</option>{props.banks.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
        </div>
      </>}
      {draft.step === 2 && <>
        <h2>Bring your questions back</h2><p>Adding to <strong>{bank?.name ?? "your bank"}</strong>. Paste the CSV response, upload a file, or try a sample.</p>
        <div id="setup-action" className="setup-action">
          <label className="setup-upload" onDragOver={event => event.preventDefault()} onDrop={event => { event.preventDefault(); void loadFile(event.dataTransfer.files[0]); }}>Drop or choose a CSV, TXT, JSON, or GIFT file<input type="file" accept=".csv,.txt,.json,.gift" disabled={busy} onChange={event => void loadFile(event.target.files?.[0])} /></label>
          <label>Text format<select value={draft.file.endsWith(".csv") ? "csv" : draft.file.endsWith(".json") ? "json" : draft.file.endsWith(".gift") ? "gift" : draft.file.endsWith(".txt") ? "txt" : "auto"} onChange={event => patch({ file: event.target.value === "auto" ? "" : `questions.${event.target.value}` })}><option value="auto">Detect automatically</option><option value="csv">CSV</option><option value="json">JSON</option><option value="gift">GIFT</option><option value="txt">Plain text</option></select></label>
          <label>Question text<textarea aria-label="Question text" rows={7} placeholder="Paste your questions here…" value={draft.text} onChange={event => patch({ text: event.target.value })} /></label>
          <div className="setup-buttons"><button className="button primary" disabled={busy || !draft.text.trim()} onClick={() => go(3)}>Validate questions</button><button className="button secondary" onClick={() => { patch({ text: sampleQuestions, file: "sample.csv" }); setMessage("Sample loaded. These example questions will be saved to your bank if you continue."); }}>Use sample questions</button></div>
          {message && <p role="status">{message}</p>}
        </div>
      </>}
      {draft.step === 3 && <>
        <h2>Check your questions</h2><p>{rows.length} questions · {errors} errors · {warnings} warnings. Read the answers and explanations before saving.</p>
        <div className="setup-preview">{rows.map((row, index) => <article key={`${row.id}-${index}`}><p className="section-label">Question {index + 1}</p><QuestionContent text={row.question || "Missing question text"} checkpoint={row.checkpoint} /><p className="setup-meta">{row.checkpoint ? checkpointLabels[row.checkpoint] : typeLabel(questionType(row))}{row.source ? ` · ${row.source}` : ""}</p>{row.image && <img className="question-image" src={row.image} alt="" />}{row.options.length > 0 ? <ol type="A">{row.options.map((option, i) => <li key={i} className="option-text"><AnswerContent text={option} codeQuestion={hasCodeContent(row.question)} />{isCorrectOption(row, i) ? " ✓" : ""}</li>)}</ol> : <p className="multiline-text"><b>Answer:</b> {formatCorrectAnswer(row) || "Missing"}</p>}<p><b>Explanation:</b> {row.explanation || "Not provided"}</p>{row.verifyNote && <p className="verify-note"><b>Verify:</b> {row.verifyNote}</p>}{row.issues.map(issue => <p className="setup-issue" key={issue}>{issue}</p>)}</article>)}</div>
        <div id="setup-action" className="setup-action"><p>{!bank ? "Choose a bank before saving." : !rows.length ? "No questions found. Add question rows below the CSV header, or check the format of your text." : errors ? "Fix the errors in your question text, then validate again." : `Ready to save to ${bank.name}.`}</p><button className="button primary" disabled={!bank || !rows.length || errors > 0} onClick={() => { const added = props.onSave(draft.bankId, rows); if (added) patch({ step: 4, added, text: "" }); }}>Save {rows.length} questions</button><button className="button secondary" onClick={() => go(2)}>Edit question text</button>{!bank && <button className="button secondary" onClick={() => go(1)}>Choose a bank</button>}</div>
      </>}
      {draft.step === 4 && <>
        <div className="setup-success" aria-hidden="true">✓</div><h2>Your bank is ready.</h2><p>{draft.added} questions saved to <strong>{bank?.name ?? "your bank"}</strong>. Practice gives you immediate feedback. Missed questions appear in Review; your results build up in Progress.</p>
        <div id="setup-action" className="setup-action"><button className="button primary" disabled={!bank?.questions} onClick={() => props.onStudy(draft.bankId)}>Start practicing</button></div>
        {!props.guided && <button className="text-button" onClick={() => setDraft(emptyDraft)}>Add another set of questions</button>}
      </>}
      {draft.step > 0 && draft.step < 3 && <button className="text-button setup-back" onClick={() => go(draft.step - 1)}>← Back</button>}
    </section>
    <p className="setup-footnote">Saved in this browser · Export a backup from More tools to keep a copy.</p>
  </div>;
}
