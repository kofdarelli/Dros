import type { CourseProject, QuestionBank, StudyQuestion, WeakTopic } from "./types";

// SECTION: Seed collections
// Empty seed arrays let the app start clean while preserving the shape expected by each page.
export const courseProjects: CourseProject[] = [];

export const banks: QuestionBank[] = [];

export const weakTopics: WeakTopic[] = [];

export const folders: Array<{ name: string; decks: number; questions: number; visibility: string }> = [];

export const smartFilters: Array<{ name: string; rule: string; matches: number }> = [];

export const calendarDays: Array<{ date: string; due: number; completed: number; focus: string; streak: boolean }> = [];

export const duplicateCandidates: Array<{ id: string; left: string; right: string; match: number; reason: string }> = [];

export const versionHistory: Array<{ version: string; change: string; author: string; date: string }> = [];

export const shareTargets: Array<{ group: string; access: string; decks: number }> = [];

// SECTION: Export and import templates
// Static labels and examples power the import page and tools page without remote services.
export const exportFormats = [
  { name: "Mistakes CSV", detail: "Wrong answers, notes, topics, review dates" },
  { name: "Printable quiz", detail: "Question sheet and separate answer key" },
  { name: "Moodle GIFT", detail: "Round-trip compatible MCQ export" },
  { name: "Question bank JSON", detail: "Full structured backup for API use" },
];

export const editorWarnings: string[] = [];

export const studyQuestions: StudyQuestion[] = [];

export const csvTemplate = "question,option_a,option_b,option_c,option_d,correct_answer,explanation,topic,difficulty";

export const giftTemplate = "::Sample question::What is the correct answer? {\n=Correct option\n~Incorrect option\n~Another incorrect option\n#### Explanation goes here.\n}";

// Column list shared by both prompts; option_e/option_f and the trailing columns are optional for imports.
export const promptCsvHeader =
  "question,option_a,option_b,option_c,option_d,option_e,option_f,correct_answer,explanation,topic,difficulty,type,source,tags,verify_note";

const sharedFormatRules = [
  "- One row per question.",
  "- type is single (one correct option), multiple (select all that apply), numeric (the answer is a number), or text (a short typed answer).",
  "- single and multiple questions need 2 to 6 options in option_a to option_f. Leave unused option columns empty.",
  "- numeric and text questions leave every option column empty.",
  "- correct_answer is one letter for single (B), comma-separated letters for multiple (A,C), the number for numeric (55), or the expected answer for text. Separate accepted alternatives with | (for example: tar|tar -xf).",
  "- difficulty must be Easy, Medium, or Hard.",
  "- topic should be a short course topic. Keep acronyms and code names as written (IPC, fork()).",
  "- source and tags are optional. Separate tags with semicolons.",
  "- verify_note stays empty unless the answer is uncertain or disputed; then say why in one sentence.",
  "- In explanation and verify_note, refer to options by their text, not their letter, because Dros can shuffle options.",
  "- Keep code exactly as written: real line breaks, the original indentation, and escape sequences such as \\n inside string literals unchanged.",
  "- Quote any field that contains commas, quotes, or line breaks, and double every quote inside a quoted field.",
];

export const aiPromptTemplate = [
  "Create multiple-choice study questions from the source material I paste below.",
  "Return only CSV text. Do not wrap it in Markdown and do not add commentary.",
  "",
  "Use this exact header:",
  promptCsvHeader,
  "",
  "Rules:",
  ...sharedFormatRules,
  "- explanation should briefly explain why the correct answer is right.",
  "",
  "Source material:",
  "[paste notes, lecture text, or textbook excerpts here]",
].join("\n");

export const extractPromptTemplate = [
  "Copy the questions from the past exams, quizzes, or practice sheets I paste or attach below into CSV.",
  "Do not write new questions and do not change the ones you copy.",
  "Return only CSV text. Do not wrap it in Markdown.",
  "",
  "Use this exact header:",
  promptCsvHeader,
  "",
  "Copying rules:",
  "- Copy every question stem and every option word for word, including code and formatting. Do not paraphrase, correct, merge, or reorder anything.",
  "- Keep every option the source shows (up to six, A to F). Never drop or add options to reach a fixed count.",
  "- Use only answers the source marks as correct: an answer key, a circled or ticked answer, or a line such as \"The correct answer is\". Never work out or guess an answer yourself.",
  "- Skip a question when no answer is marked for it.",
  "- If the marked answer looks wrong, keep it as marked and explain the doubt in verify_note.",
  "- If part of the source is hard to read, copy what you can and say which part was unclear in verify_note.",
  "- Skip questions that do not fit the types below, such as matching, drawing, long coding, or multi-part fill-in.",
  "- Put the exam, instructor, and term in source when the material shows them, for example: Quiz 1, Khabbaz, Fall 2025-26.",
  "- explanation: copy the source's explanation if it has one; otherwise write one short line on why the marked answer is right.",
  "- After the CSV, list every skipped question on its own line starting with #, for example: # Skipped Q4: matching question. Lines starting with # are ignored on import.",
  "",
  "Format rules:",
  ...sharedFormatRules,
  "",
  "Source material:",
  "[paste or attach past exams, quizzes, or practice sheets here]",
].join("\n");

// SECTION: Prompt choices
// The setup flow lets the learner pick which prompt to copy.
export const promptTemplates = [
  {
    id: "create",
    label: "Create from notes",
    description: "Writes new practice questions from lecture notes or textbook text.",
    text: aiPromptTemplate,
  },
  {
    id: "extract",
    label: "Copy from past exams",
    description: "Copies questions and marked answers word for word. Never guesses an answer.",
    text: extractPromptTemplate,
  },
] as const;

export type PromptTemplateId = (typeof promptTemplates)[number]["id"];
