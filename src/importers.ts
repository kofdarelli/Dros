import type { Difficulty, ImportRow, ParsedQuestion } from "./types";

// SECTION: Text import aliases
// These aliases let plain-text imports use common labels for answers and metadata.
const answerAliases: Record<string, string> = {
  ans: "Answer",
  answer: "Answer",
  correct: "Answer",
  explanation: "Explanation",
  rationale: "Explanation",
  topic: "Topic",
  subject: "Topic",
  difficulty: "Difficulty",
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
// Converts header-based CSV files into normalized parsed questions.
export function parseCsv(content: string): ParsedQuestion[] {
  const rows = splitCsv(content).filter((row) => row.some(Boolean));
  const [headerRow, ...bodyRows] = rows;
  if (!headerRow) return [];

  const headers = headerRow.map((header) => normalizeKey(header));
  return bodyRows.map((row, index) => {
    const values = Object.fromEntries(headers.map((header, cellIndex) => [header, row[cellIndex] ?? ""]));
    const options = ["optiona", "optionb", "optionc", "optiond", "optione"]
      .map((key) => values[key])
      .filter(Boolean);

    return {
      id: `csv-${index + 1}`,
      question: cleanMultiline(values.question),
      options,
      correctAnswer: clean(values.correctanswer || values.answer).toUpperCase(),
      explanation: clean(values.explanation),
      topic: normalizeTopic(values.topic),
      difficulty: normalizeDifficulty(values.difficulty),
      source: "CSV",
    };
  });
}

// SECTION: JSON parser
// Accepts arrays of structured question objects and supports a few common key variants.
export function parseJson(content: string): ParsedQuestion[] {
  try {
    const raw = JSON.parse(content) as Array<Record<string, unknown>>;
    if (!Array.isArray(raw)) return [];

    return raw.map((item, index) => ({
      id: `json-${index + 1}`,
      question: clean(String(item.question ?? "")),
      options: Array.isArray(item.options)
        ? item.options.map(String)
        : ["A", "B", "C", "D"].map((key) => String(item[`option_${key.toLowerCase()}`] ?? "")).filter(Boolean),
      correctAnswer: clean(String(item.correctAnswer ?? item.correct_answer ?? item.answer ?? "")).toUpperCase(),
      explanation: clean(String(item.explanation ?? "")),
      topic: normalizeTopic(String(item.topic ?? "")),
      difficulty: normalizeDifficulty(String(item.difficulty ?? "")),
      source: "JSON",
    }));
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
    const lines = block.split(/\r?\n/).map(clean).filter(Boolean);
    const questionLines: string[] = [];
    const options: string[] = [];
    let correctAnswer = "";
    let explanation = "";
    let topic = "";
    let difficulty = "";

    for (const line of lines) {
      const optionMatch = line.match(/^([A-Ea-e])[\).\-\s]+(.+)$/);
      const metaMatch = line.match(/^([\w\s]+):\s*(.+)$/);
      if (optionMatch) {
        options.push(clean(optionMatch[2]));
      } else if (metaMatch) {
        const key = answerAliases[normalizeKey(metaMatch[1])] ?? metaMatch[1];
        if (key === "Answer") correctAnswer = clean(metaMatch[2]).toUpperCase();
        else if (key === "Explanation") explanation = clean(metaMatch[2]);
        else if (key === "Topic") topic = clean(metaMatch[2]);
        else if (key === "Difficulty") difficulty = clean(metaMatch[2]);
        else questionLines.push(line);
      } else {
        questionLines.push(line.replace(/^\d+\.\s*/, ""));
      }
    }

    return {
      id: `txt-${index + 1}`,
      question: clean(questionLines.join(" ")),
      options,
      correctAnswer,
      explanation,
      topic: normalizeTopic(topic),
      difficulty: normalizeDifficulty(difficulty),
      source: "TXT",
    };
  });
}

// SECTION: GIFT parser
// Reads Moodle-style GIFT blocks and maps correct options to A-E answer letters.
export function parseGift(content: string): ParsedQuestion[] {
  const blocks = content.match(/(?:::.*?::)?[\s\S]*?\{[\s\S]*?\}/g) ?? [];

  return blocks.map((block, index) => {
    const title = block.match(/::(.*?)::/)?.[1];
    const stem = clean(block.replace(/::.*?::/, "").split("{")[0] ?? "");
    const answerBlock = block.match(/\{([\s\S]*?)\}/)?.[1] ?? "";
    const explanation = clean(answerBlock.match(/####\s*([^\n}]+)/)?.[1] ?? "");
    const options: string[] = [];
    let correctAnswer = "";

    answerBlock
      .split(/\r?\n/)
      .map(clean)
      .filter((line) => /^[~=]/.test(line))
      .forEach((line) => {
        const isCorrect = line.startsWith("=");
        const option = clean(line.slice(1).replace(/#.*/, ""));
        if (option) {
          options.push(option);
          if (isCorrect) correctAnswer = String.fromCharCode(64 + options.length);
        }
      });

    return {
      id: `gift-${index + 1}`,
      title,
      question: stem,
      options,
      correctAnswer,
      explanation,
      topic: title ? normalizeTopic(title) : "Unsorted",
      difficulty: "Medium",
      source: "GIFT",
    };
  });
}

// SECTION: Import validation
// Classifies parsed rows as valid, warning, or error before they can be committed to a bank.
export function validateQuestion(question: ParsedQuestion, fallbackId: string): ImportRow {
  const issues: string[] = [];
  const normalizedOptions = question.options.map((option) => clean(option).toLowerCase());
  const duplicateOptions = normalizedOptions.filter((option, index) => option && normalizedOptions.indexOf(option) !== index);

  if (!question.question) issues.push("Missing question text");
  if (question.options.length < 2) issues.push("Too few answer options");
  if (!question.correctAnswer) issues.push("Missing correct answer");
  if (question.correctAnswer && !/^[A-E]$/.test(question.correctAnswer)) issues.push("Correct answer must be A-E");
  if (question.correctAnswer && question.options.length && answerIndex(question.correctAnswer) >= question.options.length) {
    issues.push("Correct answer does not match an option");
  }
  if (duplicateOptions.length > 0) issues.push("Duplicate option text");
  if (!question.explanation) issues.push("Missing explanation");
  if (!question.topic) issues.push("Missing topic");

  const hasError = issues.some((issue) =>
    ["Missing question text", "Too few answer options", "Missing correct answer", "Correct answer must be A-E", "Correct answer does not match an option"].includes(issue),
  );

  return {
    ...question,
    id: question.id || fallbackId,
    question: cleanMultiline(question.question),
    options: question.options.map(clean),
    correctAnswer: clean(question.correctAnswer).toUpperCase(),
    explanation: clean(question.explanation),
    topic: normalizeTopic(question.topic || "Unsorted"),
    status: hasError ? "error" : issues.length ? "warning" : "valid",
    issues,
  };
}

// SECTION: Normalization helpers
// Keeps topic casing, difficulty values, CSV cells, and answer indexes consistent.
export function normalizeTopic(topic: string) {
  const cleaned = clean(topic);
  if (!cleaned) return "";
  return cleaned
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function normalizeDifficulty(value: string): Difficulty {
  const cleaned = clean(value).toLowerCase();
  if (cleaned.startsWith("h")) return "Hard";
  if (cleaned.startsWith("m")) return "Medium";
  return "Easy";
}

function splitCsv(content: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let index = 0; index < content.length; index += 1) {
    const char = content[index];
    const next = content[index + 1];
    if (char === '"' && next === '"') {
      cell += '"';
      index += 1;
    } else if (char === '"') {
      inQuotes = !inQuotes;
    } else if (char === "," && !inQuotes) {
      row.push(cleanCsvCell(cell));
      cell = "";
    } else if ((char === "\n" || char === "\r") && !inQuotes) {
      if (char === "\r" && next === "\n") index += 1;
      row.push(cleanCsvCell(cell));
      rows.push(row);
      row = [];
      cell = "";
    } else {
      cell += char;
    }
  }

  row.push(cleanCsvCell(cell));
  rows.push(row);
  return rows;
}

function answerIndex(answer: string) {
  return answer.charCodeAt(0) - 65;
}

function normalizeKey(value: string) {
  return clean(value).toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Missing CSV columns normalize to empty values so validation can report them.
function clean(value: string = "") {
  return value.replace(/\s+/g, " ").trim();
}

function cleanCsvCell(value: string) {
  return value.trim();
}

function cleanMultiline(value: string = "") {
  return value
    .replace(/\\r\\n|\\n|\\r/g, "\n")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => clean(line))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
