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

export const aiPromptTemplate = [
  "Create multiple-choice study questions from the source material I paste below.",
  "Return only CSV text. Do not wrap it in Markdown and do not add commentary.",
  "",
  "Use this exact header:",
  "question,option_a,option_b,option_c,option_d,correct_answer,explanation,topic,difficulty",
  "",
  "Rules:",
  "- One row per question.",
  "- Include exactly four answer options per row.",
  "- correct_answer must be A, B, C, or D.",
  "- difficulty must be Easy, Medium, or Hard.",
  "- topic should be a short course topic.",
  "- explanation should briefly explain why the correct answer is right.",
  "- Quote any field that contains commas, quotes, or line breaks.",
  "",
  "Source material:",
  "[paste notes, lecture text, or textbook excerpts here]",
].join("\n");
