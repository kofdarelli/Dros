import { useMemo, useState } from "react";
import { optionPresentation, splitQuestionContent } from "./questionLayout";

// SECTION: Readable code without a runtime editor or executable question content
// React escapes tokens; imported HTML is never interpreted as markup.
const tokenPattern = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/.*$|\b(?:int|void|char|double|float|return|if|else|for|while|const|static|unsigned|long|NULL|true|false|pid_t|pthread_t)\b|\b\d+(?:\.\d+)?\b|#\s*(?:include|define))/g;
function Tokens({ text }: { text: string }) {
  return <>{text.split(tokenPattern).map((part, index) => {
    const kind = /^\/\//.test(part) ? "comment" : /^["']/.test(part) ? "string" : /^\d/.test(part) ? "number" : /^(?:#|int$|void$|char$|double$|float$|return$|if$|else$|for$|while$|const$|static$|unsigned$|long$|NULL$|true$|false$|pid_t$|pthread_t$)/.test(part) ? "keyword" : "";
    return kind ? <span className={`syntax-${kind}`} key={index}>{part}</span> : part;
  })}</>;
}
export function CodePanel({ text, label = "Code", commands = false, highlightBlank, selectedLine, onSelectLine }: { text: string; label?: string; commands?: boolean; highlightBlank?: boolean; selectedLine?: number; onSelectLine?: (line: number) => void }) {
  const [wrap, setWrap] = useState(false);
  const [message, setMessage] = useState("");
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); setMessage("Copied"); }
    catch { setMessage("Select the code to copy it"); }
  };
  return <section className={`code-panel ${commands ? "command-panel" : ""}`} aria-label={label}>
    <header className="code-panel-toolbar">
      <strong>{label}</strong>
      <div><button type="button" aria-pressed={wrap} onClick={() => setWrap(value => !value)}>Wrap lines</button><button type="button" onClick={copy}>Copy</button></div>
    </header>
    {message && <p className="code-copy-status" role="status">{message}</p>}
    <pre className={wrap ? "code-source wrap-code" : "code-source"} tabIndex={0} aria-label={`${label}, scroll to read long lines`}><code>{text.split("\n").map((line, index) => <span className={`code-line ${(highlightBlank && /_{3,}/.test(line)) || selectedLine === index + 1 ? "highlighted-line" : ""}`} key={index}>{onSelectLine ? <button type="button" className="code-line-number line-picker" aria-label={`Select line ${index + 1}`} aria-pressed={selectedLine === index + 1} onClick={() => onSelectLine(index + 1)}>{index + 1}</button> : <span className="code-line-number" aria-hidden="true">{index + 1}</span>}<span className="code-line-text"><Tokens text={line || " "} /></span></span>)}</code></pre>
  </section>;
}
export function QuestionContent({ text, checkpoint, selectedLine, onSelectLine }: { text: string; checkpoint?: "fill" | "line" | "output"; selectedLine?: number; onSelectLine?: (line: number) => void }) {
  const blocks = useMemo(() => splitQuestionContent(text), [text]);
  let codeNumber = 0;
  const last = blocks[blocks.length - 1];
  const task = blocks.some(block => block.kind !== "prose") && last?.kind === "prose" && /\?|How many|Following|DROS checkpoint/.test(last.text) && last.text.length < 650 ? last : undefined;
  const reading = task ? blocks.filter(block => block !== task && !/^Consider the below (?:piece of )?C code(?: snippet)?:$/.test(block.text)) : blocks;
  return <div className="question-content">{task && <div className="code-task"><p className="section-label">Your task</p><p>{task.text}</p></div>}{reading.map((block, index) => block.kind === "prose"
    ? <div className="question-prose" key={index}>{block.text.split(/\n\s*\n/).map((paragraph, i) => <p key={i}>{paragraph}</p>)}</div>
    : <CodePanel key={index} text={block.text} highlightBlank={checkpoint === "fill"} selectedLine={selectedLine} onSelectLine={checkpoint === "line" ? onSelectLine : undefined} commands={block.kind === "commands"} label={block.label ?? (block.kind === "commands" ? "Commands" : ++codeNumber > 1 ? `Code ${codeNumber}` : "Code")} />)}</div>;
}
export function AnswerContent({ text, codeQuestion }: { text: string; codeQuestion: boolean }) {
  const kind = optionPresentation(text, codeQuestion);
  if (kind === "plain") return <div className="option-text">{text}</div>;
  return <div className="option-text formatted-answer"><small>{kind === "output" ? "Output" : "Code"}</small><pre><code>{text.replace(/\s*↵\s*/g, "\n")}</code></pre></div>;
}
