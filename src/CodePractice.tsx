import { useMemo, useState } from "react";
import type { ParsedQuestion } from "./types";
import { checkpointLabels, learningModel, type CheckpointMode, type ProcessNode } from "./codeLearning";

export function CheckpointAnswer({ mode, value, answered, onChange, onSubmit }: { mode: CheckpointMode; value: string; answered: boolean; onChange: (value: string) => void; onSubmit: () => void }) {
  return <form className="checkpoint-answer" onSubmit={event => { event.preventDefault(); onSubmit(); }}>
    <p className="section-label">Code checkpoint</p>
    <label>{checkpointLabels[mode]}
      {mode === "line" ? <input aria-label="Faulty line number" type="number" min={1} step={1} value={value} disabled={answered} onChange={event => onChange(event.target.value)} />
        : <textarea className="checkpoint-input" aria-label={mode === "fill" ? "Missing statement" : "Predicted output"} rows={mode === "fill" ? 3 : 5} spellCheck={false} autoCapitalize="off" autoCorrect="off" value={value} disabled={answered} onChange={event => onChange(event.target.value)} placeholder={mode === "fill" ? "Complete the highlighted blank…" : "Enter each output line on its own line…"} />}
    </label>
    <p className="rule-note">{mode === "line" ? "Select a line number in the code, or type it here." : mode === "fill" ? "Formatting outside quoted strings is ignored. Names, punctuation, and string contents must match an accepted statement." : "Output is case-sensitive. Keep line order and spaces; a final newline is optional."}</p>
    {!answered && <button className="button primary" disabled={!value.trim() || (mode === "line" && (!Number.isInteger(Number(value)) || Number(value) < 1))}>Check answer</button>}
  </form>;
}
function ProcessTree({ nodes }: { nodes: ProcessNode[] }) {
  const depth = Math.max(...nodes.map(node => node.depth));
  const positions = new Map(nodes.map(node => {
    const row = nodes.filter(item => item.depth === node.depth); const x = (row.indexOf(node) + 1) * 800 / (row.length + 1);
    return [node.id, { x, y: 45 + node.depth * 90 }];
  }));
  return <div className="process-tree"><svg viewBox={`0 0 800 ${100 + depth * 90}`} role="img" aria-label={`${nodes.length} processes: ${nodes.map(n => n.parent ? `${n.parent} creates ${n.id}` : `${n.id} is the initial process`).join('; ')}`}>
    {nodes.filter(n => n.parent).map(node => { const p = positions.get(node.parent!)!, c = positions.get(node.id)!; return <path key={node.id} d={`M${p.x} ${p.y+16} V${c.y-28} H${c.x} V${c.y-16}`} fill="none" stroke="currentColor" strokeWidth="2" />; })}
    {nodes.map(node => { const p = positions.get(node.id)!; return <g key={node.id}><rect x={p.x-30} y={p.y-16} width={60} height={32} rx={10} /><text x={p.x} y={p.y+5} textAnchor="middle">{node.id}</text></g>; })}
  </svg></div>;
}
export function VisualExplanation({ question }: { question: Pick<ParsedQuestion, "question"> }) {
  const model = useMemo(() => learningModel(question), [question.question]);
  const [step, setStep] = useState(0);
  if (!model) return null;
  if (model.kind === "pipe") return <section className="learning-visual" aria-label="Visual explanation"><p className="section-label">Visual explanation</p><h3>{model.title}</h3><div className="pipe-flow"><div><strong>Writer</strong><code>write(fd[1], …)</code></div><span aria-hidden="true">→</span><div><strong>Pipe buffer</strong><small>Bytes flow in one direction</small></div><span aria-hidden="true">→</span><div><strong>Reader</strong><code>read(fd[0], …)</code></div></div><p>fd[1] writes; fd[0] reads. Close pipe ends each process does not use. Reading an empty pipe blocks while writers remain; EOF arrives once all write ends are closed.</p>{model.redirected && <p>For a pipeline, <code>dup2(fd[1], 1)</code> connects standard output to the write end; <code>dup2(fd[0], 0)</code> connects standard input to the read end.</p>}<small>This is the pipe mechanism, not a simulation of every statement in the program.</small></section>;
  if (model.kind === "rr") {
    const current = model.slices[Math.min(step, model.slices.length-1)];
    const end = model.slices[model.slices.length-1].end;
    const average = model.processes.reduce((sum,p)=>sum+p.waiting,0)/model.processes.length;
    return <section className="learning-visual" aria-label="Visual explanation"><p className="section-label">Visual explanation</p><h3>{model.title}</h3><p>Quantum: {model.quantum}. Arrivals enter the ready queue before the running process is requeued at a quantum boundary.</p><div className="rr-timeline" role="group" aria-label={model.slices.map(s=>`${s.id}, time ${s.start} to ${s.end}`).join('; ')}>{model.slices.map((slice,i)=><button type="button" key={i} className={i===step ? "active" : ""} style={{flexGrow:slice.end-slice.start}} aria-label={`${slice.id}, ${slice.start} to ${slice.end}`} aria-pressed={i===step} onClick={()=>setStep(i)}><strong>{slice.id}</strong><small>{slice.start}–{slice.end}</small></button>)}</div><div className="trace-current" aria-live="polite"><strong>{current.id} runs from {current.start} to {current.end}</strong><p>{step+1} of {model.slices.length} CPU slices · final time {end}</p></div><TraceControls step={step} count={model.slices.length} onStep={setStep}/><div className="rr-results"><table><caption>Waiting time = completion − arrival − burst</caption><thead><tr><th>Process</th><th>Arrival</th><th>Burst</th><th>Completion</th><th>Waiting</th></tr></thead><tbody>{model.processes.map(p=><tr key={p.id}><td>{p.id}</td><td>{p.arrival}</td><td>{p.burst}</td><td>{p.finish}</td><td>{p.waiting}</td></tr>)}</tbody></table></div><p>Average waiting time: <strong>{Number(average.toFixed(2))}</strong>.</p><small>Zero switching overhead assumed. This explains the supplied process table, not an operating-system execution trace.</small></section>;
  }
  const current = model.steps[Math.min(step, model.steps.length-1)];
  return <section className="learning-visual" aria-label="Visual explanation"><p className="section-label">Visual explanation</p><h3>{model.title}</h3><ProcessTree nodes={current.nodes}/><div className="trace-current" aria-live="polite"><strong>{current.title}</strong><p>{current.detail}</p>{current.printed && <div className="print-event"><code>{JSON.stringify(current.printed.text)}</code><span>× {current.printed.count} print events</span></div>}</div><TraceControls step={step} count={model.steps.length} onStep={setStep}/><p className="rule-note">{model.note}</p></section>;
}
function TraceControls({ step, count, onStep }: { step:number; count:number; onStep:(value:number)=>void }) {
  return <div className="trace-controls"><button type="button" className="button secondary" disabled={step===0} onClick={()=>onStep(step-1)}>Previous step</button><span>Step {step+1} / {count}</span><button type="button" className="button secondary" disabled={step===count-1} onClick={()=>onStep(step+1)}>Next step</button></div>;
}
