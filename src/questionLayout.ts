// SECTION: Lossless question segmentation
// Prefer explicit fences; recognize standalone C snippets from older CSV question banks.
export type ContentBlock = { kind: "prose" | "code" | "commands"; text: string; label?: string };
const codeStart = /^(?:#\s*(?:include|define|if|endif)|(?:int|void|double|float|char|pid_t|pthread_t|bool|unsigned|long|struct|typedef|static|const)\b.*(?:[;{=]|\([^)]*\))|(?:while|for|if)\s*\(|(?:fork|printf|scanf|wait|exit|pipe|close|dup2|execlp?)\s*\()/;
const shellStart = /^(?:\$\s+|gcc\s|clang\s|\.\/|make(?:\s|$)|(?:history|tar|apt-get)\s)/;
const labelLine = /^(?:FILE\s*\d*\s*:\s*.+|COMMANDS\s*:|CODE\s*:|(?:program|semester)\.c\s*:?)$/i;

// Count braces outside strings/comments so printf("{") cannot swallow the following task.
function braceChange(line: string) {
  const withoutStrings = line.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, "").replace(/\/\/.*$/, "");
  return [...withoutStrings].reduce((depth, char) => depth + (char === "{" ? 1 : char === "}" ? -1 : 0), 0);
}
export function splitQuestionContent(text: string): ContentBlock[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ContentBlock[] = [];
  let prose: string[] = [];
  const flush = () => { if (prose.some(line => line.trim())) blocks.push({ kind: "prose", text: prose.join("\n").trim() }); prose = []; };
  for (let i = 0; i < lines.length;) {
    const line = lines[i], trimmed = line.trim();
    const fence = trimmed.match(/^```([\w+-]*)\s*$/);
    const nextIndex = lines.findIndex((value, index) => index > i && Boolean(value.trim()));
    const next = nextIndex >= 0 ? lines[nextIndex].trim() : "";
    let label: string | undefined;
    if (labelLine.test(trimmed) && (codeStart.test(next) || shellStart.test(next) || next.startsWith("```"))) {
      label = trimmed.replace(/:$/, "");
      i = nextIndex;
    }
    const current = lines[i]?.trim() ?? "";
    const currentFence = current.match(/^```([\w+-]*)\s*$/);
    if (fence || currentFence) {
      flush();
      const language = (currentFence ?? fence)![1];
      const body: string[] = [];
      i++;
      while (i < lines.length && !/^```\s*$/.test(lines[i].trim())) body.push(lines[i++]);
      if (i < lines.length) i++;
      blocks.push({ kind: /^(sh|bash|shell|console)$/.test(language) ? "commands" : "code", text: body.join("\n"), label });
      continue;
    }
    if (codeStart.test(current) || shellStart.test(current)) {
      flush();
      const kind = shellStart.test(current) ? "commands" : "code";
      const body: string[] = [];
      let depth = 0;
      while (i < lines.length) {
        const value = lines[i], clean = value.trim();
        if (body.length && labelLine.test(clean)) break;
        const following = lines.slice(i + 1).find(item => item.trim())?.trim() ?? "";
        if (kind === "commands") {
          if (!shellStart.test(clean)) break;
        } else if (depth <= 0 && !codeStart.test(clean) && !/^(?:[{}];?|\/\/|\/\*|\*|else\b)/.test(clean)) {
          if (clean || !codeStart.test(following)) break;
        }
        body.push(value); depth += braceChange(value); i++;
      }
      while (body[body.length - 1] === "") body.pop();
      blocks.push({ kind, text: body.join("\n"), label });
      continue;
    }
    if (label) prose.push(label);
    prose.push(lines[i++]);
  }
  flush();
  return blocks;
}
export function hasCodeContent(text: string) { return splitQuestionContent(text).some(block => block.kind !== "prose"); }
export function optionPresentation(text: string, codeQuestion: boolean): "code" | "output" | "plain" {
  if (codeStart.test(text.trim()) || /^(?:dup2|execlp?|WEXITSTATUS|WIFEXITED|WTERMSIG)\s*\(/.test(text.trim())) return "code";
  if (codeQuestion && /\n|↵/.test(text)) return "output";
  return "plain";
}
