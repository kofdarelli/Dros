import { checkpointIssues, readCheckpoint } from "./codeLearning";
import { answerAlternatives, answerLetters, isChoiceType, isWebImage, letterToIndex, maxOptions, optionLetters, parseNumber } from "./answers";
import type { Difficulty, ImportRow, ParsedQuestion, QuestionType } from "./types";

// SECTION: Text import aliases
// These aliases let plain-text imports use common labels for answers and metadata.
const answerAliases: Record<string, string> = {
  ans: "Answer",
  answer: "Answer",
  correct: "Answer",
  correctanswer: "Answer",
  explanation: "Explanation",
  rationale: "Explanation",
  topic: "Topic",
  subject: "Topic",
  difficulty: "Difficulty",
  type: "Type",
  source: "Source",
  tags: "Tags",
  image: "Image",
  verify: "Verify",
  verifynote: "Verify",
};

// SECTION: Format detection and import dispatch
// Detects a source format, routes content to the matching parser, then validates every row.
export function detectFormat(fileName: string, content: string) {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".gift")) return "GIFT";
  if (lower.endsWith(".json") || content.trim().startsWith("[")) return "JSON";
  if (lower.endsWith(".csv") || content.includes("correct_answer")) return "CSV";
  return "TXT";
}

export function parseImport(fileName: string, content: string): ImportRow[] {
  const format = detectFormat(fileName, content);
  let questions: ParsedQuestion[] = [];

  if (format === "CSV") questions = parseCsv(content);
  if (format === "JSON") questions = parseJson(content);
  if (format === "GIFT") questions = parseGift(content);
  if (format === "TXT") questions = parseText(content);

  return questions.map((question, index) => validateQuestion(question, `${format}-${index + 1}`));
}

// SECTION: CSV parser
// Converts header-based CSV files into normalized parsed questions. A row starting with "#" and with no
// correct answer is a comment (for example an AI listing the questions it skipped) and is ignored;
// questions that start with "#include" still have an answer, so they are kept.
const optionKeys = optionLetters.map((letter) => `option${letter.toLowerCase()}`);

export function parseCsv(content: string): ParsedQuestion[] {
  const rows = splitCsv(content).filter((row) => row.some((cell) => cell.trim()));
  const [headerRow, ...bodyRows] = rows;
  if (!headerRow) return [];

  const headers = headerRow.map((header) => normalizeKey(header));
  const answerColumn = ["correctanswer", "answer", "correct"].map((key) => headers.indexOf(key)).find((index) => index >= 0) ?? -1;
  return bodyRows
    .filter((row) => !(row[0]?.trim().startsWith("#") && !row[answerColumn]?.trim()))
    .map((row, index) => {
      const values = Object.fromEntries(headers.map((header, cellIndex) => [header, row[cellIndex] ?? ""]));
      const pick = (...keys: string[]) => keys.map((key) => values[key]).find((value) => value?.trim()) ?? "";
      const difficulty = readDifficulty(values.difficulty);
      const type = readType(pick("type", "questiontype", "kind"));
      const checkpoint = readCheckpoint(pick("checkpoint"));

      return {
        id: `csv-${index + 1}`,
        type: type.value,
        checkpoint,
        question: cleanMultiline(values.question),
        options: optionKeys.map((key) => cleanMultiline(values[key])).filter(Boolean),
        correctAnswer: checkpoint ? pick("correctanswer", "answer", "correct").replace(/\r\n?/g, "\n") : clean(pick("correctanswer", "answer", "correct")),
        explanation: cleanMultiline(values.explanation),
        topic: normalizeTopic(values.topic),
        difficulty: difficulty.value,
        source: clean(pick("source")) || "CSV",
        tags: splitTags(pick("tags", "tag")),
        image: clean(pick("image", "imageurl")) || undefined,
        verifyNote: cleanMultiline(pick("verifynote", "verify", "disputed", "caution")) || undefined,
        parseIssues: [...type.issues, ...difficulty.issues, ...(pick("checkpoint") && !checkpoint ? ["Unknown code checkpoint mode"] : [])],
      };
    });
}

// SECTION: JSON parser
// Accepts arrays of structured question objects and supports a few common key variants.
export function parseJson(content: string): ParsedQuestion[] {
  try {
    const raw = JSON.parse(content) as Array<Record<string, unknown>>;
    if (!Array.isArray(raw)) return [];

    return raw.map((item, index) => {
      const text = (value: unknown) => (value === undefined || value === null ? "" : String(value));
      const answer = item.correctAnswer ?? item.correct_answer ?? item.answer ?? "";
      const difficulty = readDifficulty(text(item.difficulty));
      const type = readType(text(item.type ?? item.questionType ?? item.question_type));
      const checkpoint = readCheckpoint(item.checkpoint);
      const tags = Array.isArray(item.tags) ? item.tags.map(String) : splitTags(text(item.tags));

      return {
        id: `json-${index + 1}`,
        type: type.value,
        checkpoint,
        question: cleanMultiline(text(item.question)),
        options: (Array.isArray(item.options)
          ? item.options.map(text)
          : optionLetters.map((letter) => text(item[`option_${letter.toLowerCase()}`]))
        ).map(cleanMultiline).filter(Boolean),
        correctAnswer: checkpoint ? text(answer).replace(/\r\n?/g, "\n") : clean(Array.isArray(answer) ? answer.map(String).join(",") : text(answer)),
        explanation: cleanMultiline(text(item.explanation)),
        topic: normalizeTopic(text(item.topic)),
        difficulty: difficulty.value,
        source: clean(text(item.source)) || "JSON",
        tags: tags.map(clean).filter(Boolean),
        image: clean(text(item.image ?? item.imageUrl ?? item.image_url)) || undefined,
        verifyNote: cleanMultiline(text(item.verifyNote ?? item.verify_note ?? item.verify)) || undefined,
        parseIssues: [...type.issues, ...difficulty.issues, ...(item.checkpoint && !checkpoint ? ["Unknown code checkpoint mode"] : [])],
      };
    });
  } catch {
    return [];
  }
}

// SECTION: Plain-text parser
// Splits text blocks into question stems, answer options, and metadata lines.
export function parseText(content: string): ParsedQuestion[] {
  const blocks = content
    .split(/\n\s*\n(?=\d+\.|::|[A-Z][\w\s-]+:)/)
    .map((block) => block.trim())
    .filter(Boolean);

  return blocks.map((block, index) => {
    const lines = block.split(/\r?\n/).map(trimEnd).filter((line) => line.trim());
    const questionLines: string[] = [];
    const options: string[] = [];
    const meta: Record<string, string> = {};

    for (const line of lines) {
      const trimmed = line.trim();
      const optionMatch = trimmed.match(/^([A-Fa-f])[\).\-\s]+(.+)$/);
      const metaMatch = trimmed.match(/^([\w\s]+):\s*(.+)$/);
      const metaKey = metaMatch ? answerAliases[normalizeKey(metaMatch[1])] : undefined;
      if (optionMatch && !metaKey) {
        options.push(clean(optionMatch[2]));
      } else if (metaMatch && metaKey) {
        meta[metaKey] = clean(metaMatch[2]);
      } else {
        questionLines.push(questionLines.length ? line : line.replace(/^\s*\d+\.\s*/, ""));
      }
    }

    const difficulty = readDifficulty(meta.Difficulty);
    const type = readType(meta.Type ?? "");
    return {
      id: `txt-${index + 1}`,
      type: type.value,
      question: cleanMultiline(questionLines.join("\n")),
      options,
      correctAnswer: meta.Answer ?? "",
      explanation: meta.Explanation ?? "",
      topic: normalizeTopic(meta.Topic ?? ""),
      difficulty: difficulty.value,
      source: meta.Source || "TXT",
      tags: splitTags(meta.Tags ?? ""),
      image: meta.Image || undefined,
      verifyNote: meta.Verify || undefined,
      parseIssues: [...type.issues, ...difficulty.issues],
    };
  });
}

// SECTION: GIFT parser
// Reads Moodle-style GIFT blocks: multiple choice (one or several "=" answers, or positive "~%n%"
// weights), true/false ({T}/{F}), numeric ({#55}) and short answer (only "=" lines).
export function parseGift(content: string): ParsedQuestion[] {
  // Braces escaped as \{ \} belong to the text (code), not to the answer block.
  const blocks = content.match(/(?:::.*?::)?(?:\\[\s\S]|[^{\\])*\{(?:\\[\s\S]|[^}\\])*\}/g) ?? [];

  return blocks.map((block, index) => {
    const rawTitle = block.match(/::(.*?)::/)?.[1];
    const title = rawTitle === undefined ? undefined : unescapeGift(rawTitle);
    const openBrace = findUnescaped(block, "{");
    const stem = cleanMultiline(unescapeGift(block.slice(0, openBrace).replace(/::.*?::/, "")));
    const answerBlock = block.slice(openBrace + 1, block.length - 1);
    const explanation = cleanMultiline(unescapeGift(answerBlock.match(/####\s*([^\n]+)/)?.[1] ?? ""));
    const body = answerBlock.replace(/####[^\n]*/, "").trim();
    const base = {
      id: `gift-${index + 1}`,
      title,
      question: stem,
      explanation,
      topic: title ? normalizeTopic(title) : "Unsorted",
      difficulty: "Medium" as Difficulty,
      source: "GIFT",
    };

    if (/^(T|TRUE|F|FALSE)$/i.test(body)) {
      return { ...base, type: "single" as QuestionType, options: ["True", "False"], correctAnswer: /^T/i.test(body) ? "A" : "B" };
    }
    if (body.startsWith("#")) {
      const values = body.slice(1).split(/\s*=\s*/).map((part) => part.split(":")[0].replace(/^#/, "").trim()).filter(Boolean);
      return { ...base, type: "numeric" as QuestionType, options: [], correctAnswer: values.join("|") };
    }

    // Lines that do not start with ~ or = continue the previous answer.
    const lines = body
      .split(/\r?\n|\s+(?=(?<!\\)[~=])/)
      .map(trimEnd)
      .reduce<string[]>((all, line) => {
        if (/^\s*[~=]/.test(line)) all.push(line.trim());
        else if (all.length && line.trim()) all[all.length - 1] += `\n${line}`;
        return all;
      }, []);
    const optionText = (line: string) => cleanMultiline(unescapeGift(stripGiftFeedback(line.slice(1).replace(/^%-?\d+(?:\.\d+)?%/, ""))));
    if (lines.length && lines.every((line) => line.startsWith("="))) {
      const values = lines.map(optionText).filter(Boolean);
      if (values.length > 1 || !values.length) {
        return { ...base, type: "text" as QuestionType, options: [], correctAnswer: values.join("|") };
      }
    }

    const options: string[] = [];
    const correct: string[] = [];
    lines.forEach((line) => {
      const weight = line.match(/^~%(-?\d+(?:\.\d+)?)%/);
      const option = optionText(line);
      if (!option) return;
      options.push(option);
      if (line.startsWith("=") || (weight && Number(weight[1]) > 0)) correct.push(optionLetters[options.length - 1] ?? "");
    });

    return {
      ...base,
      type: (correct.length > 1 ? "multiple" : "single") as QuestionType,
      options,
      correctAnswer: correct.join(","),
    };
  });
}

function findUnescaped(text: string, char: string) {
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === "\\") index += 1;
    else if (text[index] === char) return index;
  }
  return -1;
}

// Removes "#feedback" after an answer while keeping escaped \# characters.
function stripGiftFeedback(value: string) {
  const index = findUnescaped(value, "#");
  return index < 0 ? value : value.slice(0, index);
}

// Left-to-right so "\\n" (an escaped backslash before n, as in code) stays a backslash and n.
function unescapeGift(value: string) {
  return value.replace(/\\([\s\S])/g, (_match, char: string) => (char === "n" ? "\n" : char));
}

// SECTION: Import validation
// Infers the question type, normalizes the answer, and classifies rows as valid, warning, or error
// before they can be committed to a bank.
const blockingIssues = new Set([
  "Missing question text",
  "Too few answer options",
  "Too many answer options",
  "Missing correct answer",
  "Correct answer must be option letters (A-F)",
  "Correct answer does not match an option",
  "Numeric answer must be a number",
]);

export function inferQuestionType(question: Pick<ParsedQuestion, "type" | "options" | "correctAnswer">): QuestionType {
  if (question.type) return question.type;
  const letters = answerLetters(question.correctAnswer);
  if (!question.options.length && question.correctAnswer.trim()) {
    return answerAlternatives(question.correctAnswer).every((value) => parseNumber(value) !== null) ? "numeric" : "text";
  }
  return letters.length > 1 ? "multiple" : "single";
}

export function validateQuestion(question: ParsedQuestion, fallbackId: string): ImportRow {
  const issues: string[] = [...(question.parseIssues ?? [])];
  const type = inferQuestionType(question);
  const options = question.options.map(cleanMultiline).filter(Boolean);
  const rawAnswer = question.checkpoint ? question.correctAnswer.replace(/\r\n?/g, "\n") : clean(question.correctAnswer);
  let correctAnswer = rawAnswer;

  if (!question.question.trim()) issues.push("Missing question text");
  if (!rawAnswer) issues.push("Missing correct answer");

  if (isChoiceType(type)) {
    const normalizedOptions = options.map((option) => clean(option).toLowerCase());
    const hasDuplicates = normalizedOptions.some((option, index) => normalizedOptions.indexOf(option) !== index);
    const letters = answerLetters(rawAnswer);
    if (options.length < 2) issues.push("Too few answer options");
    if (options.length > maxOptions) issues.push("Too many answer options");
    if (rawAnswer && !letters.length) issues.push("Correct answer must be option letters (A-F)");
    if (letters.some((letter) => letterToIndex(letter) >= options.length)) issues.push("Correct answer does not match an option");
    if (type === "single" && letters.length > 1) issues.push("Several correct letters given; imported as select all that apply");
    if (hasDuplicates) issues.push("Duplicate option text");
    if (letters.length) correctAnswer = letters.join(",");
  } else {
    if (options.length) issues.push(`Options are ignored for ${type} questions`);
    if (type === "numeric" && rawAnswer && answerAlternatives(rawAnswer).some((value) => parseNumber(value) === null)) {
      issues.push("Numeric answer must be a number");
    }
  }

  if (!question.explanation.trim()) issues.push("Missing explanation");
  if (!question.topic.trim()) issues.push("Missing topic");
  if (question.image && !isWebImage(question.image)) issues.push("Image must be a web address (https://) or data URL");

  const finalType: QuestionType = type === "single" && answerLetters(rawAnswer).length > 1 ? "multiple" : type;
  const checkpointErrors = checkpointIssues({ ...question, type: finalType, correctAnswer });
  issues.push(...checkpointErrors);
  const { parseIssues: _parseIssues, ...rest } = question;

  return {
    ...rest,
    id: question.id || fallbackId,
    type: finalType,
    question: cleanMultiline(question.question),
    options: isChoiceType(finalType) ? options : [],
    correctAnswer,
    explanation: cleanMultiline(question.explanation),
    topic: normalizeTopic(question.topic || "Unsorted"),
    status: checkpointErrors.length || issues.includes("Unknown code checkpoint mode") || issues.some((issue) => blockingIssues.has(issue)) ? "error" : issues.length ? "warning" : "valid",
    issues,
  };
}

// SECTION: Normalization helpers
// Topics keep the author's casing (IPC stays IPC, fork() stays fork()); only whitespace is tidied.
export function normalizeTopic(topic: string = "") {
  return clean(topic);
}

function readDifficulty(value: string = ""): { value: Difficulty; issues: string[] } {
  const cleaned = clean(value).toLowerCase();
  if (cleaned === "easy" || cleaned === "e") return { value: "Easy", issues: [] };
  if (cleaned === "medium" || cleaned === "m" || cleaned === "med") return { value: "Medium", issues: [] };
  if (cleaned === "hard" || cleaned === "h") return { value: "Hard", issues: [] };
  if (!cleaned) return { value: "Easy", issues: ["Missing difficulty; set to Easy"] };
  return { value: "Easy", issues: [`Difficulty "${clean(value)}" not recognized; set to Easy`] };
}

function readType(value: string): { value?: QuestionType; issues: string[] } {
  const cleaned = clean(value).toLowerCase().replace(/[^a-z]/g, "");
  if (!cleaned) return { issues: [] };
  if (["single", "mcq", "choice", "singlechoice", "multiplechoice"].includes(cleaned)) return { value: "single", issues: [] };
  if (["multiple", "multi", "selectall", "selectallthatapply", "checkbox", "multipleanswer", "multipleanswers"].includes(cleaned)) return { value: "multiple", issues: [] };
  if (["numeric", "number", "numerical"].includes(cleaned)) return { value: "numeric", issues: [] };
  if (["text", "short", "shortanswer", "fillin", "fillintheblank"].includes(cleaned)) return { value: "text", issues: [] };
  return { issues: [`Question type "${clean(value)}" not recognized; type inferred from the answer`] };
}

function splitTags(value: string = "") {
  return value.split(/[;,|]/).map(clean).filter(Boolean);
}

function splitCsv(content: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    const next = content[index + 1];
    if (char === '"' && inQuotes && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(cell);
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  row.push(cell);
  rows.push(row);
  return rows;
}

function normalizeKey(value: string) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Single-line fields (answers, topics, tags): collapse all whitespace.
function clean(value: string = "") {
  return value.replace(/\s+/g, " ").trim();
}

function trimEnd(value: string) {
  return value.replace(/\s+$/, "");
}

// Multi-line fields (questions, options, explanations): keep line breaks and leading indentation so code
// survives. Literal "\n" sequences are turned into line breaks only when the text has no real line breaks,
// and never inside string literals, so printf("a\n") stays intact.
export function cleanMultiline(value: string = "") {
  let text = value.replace(/\r\n?/g, "\n");
  if (!text.includes("\n")) text = unescapeLineBreaks(text);
  const result = text
    .split("\n")
    .map(trimEnd)
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\n+|\n+$/g, "");
  return result.includes("\n") ? result : result.trim();
}

// Only double-quoted string literals are protected; apostrophes in prose ("process's") are left alone.
function unescapeLineBreaks(text: string) {
  let result = "";
  let inString = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    const next = text[index + 1];
    if (inString) {
      if (char === "\\" && next !== undefined) {
        result += char + next;
        index += 1;
        continue;
      }
      if (char === '"') inString = false;
      result += char;
    } else if (char === '"') {
      inString = true;
      result += char;
    } else if (char === "\\" && (next === "n" || next === "r")) {
      if (next === "n") result += "\n";
      index += 1;
      if (next === "r" && text[index + 1] === "\\" && text[index + 2] === "n") {
        result += "\n";
        index += 2;
      }
    } else {
      result += char;
    }
  }
  return result;
}
