import { normalizeOutput, normalizeStatement } from "./codeLearning";
import type { ParsedQuestion, QuestionType } from "./types";

// SECTION: Answer model
// Single-choice answers are one letter ("B"), multiple-choice answers are sorted comma-separated
// letters ("A,C"), and numeric/text answers hold the expected value with "|" between accepted alternatives.
export const optionLetters = ["A", "B", "C", "D", "E", "F"];
export const maxOptions = optionLetters.length;

type AnswerShape = Pick<ParsedQuestion, "type" | "options" | "correctAnswer" | "checkpoint">;

export function questionType(question: Pick<ParsedQuestion, "type">): QuestionType {
  return question.type ?? "single";
}

export function isChoiceType(type: QuestionType) {
  return type === "single" || type === "multiple";
}

// Reads "A,C", "A, C", "A;C", "A and C" or "AC" as a set of option letters. Returns [] for anything else.
export function answerLetters(answer: string): string[] {
  const upper = answer.toUpperCase().trim();
  if (!upper) return [];
  const compact = /^[A-F]{1,6}$/.test(upper) ? upper.split("") : null;
  const separated = /^[A-F](\s*(?:,|;|\/|&|\+|\bAND\b|\s)\s*[A-F])*$/.test(upper)
    ? upper.split(/\s*(?:,|;|\/|&|\+|\bAND\b|\s)\s*/).filter(Boolean)
    : null;
  const letters = compact ?? separated;
  if (!letters) return [];
  return [...new Set(letters)].sort();
}

export function normalizeChoiceAnswer(answer: string) {
  return answerLetters(answer).join(",");
}

export function letterToIndex(letter: string) {
  return letter.toUpperCase().charCodeAt(0) - 65;
}

export function indexToLetter(index: number) {
  return String.fromCharCode(65 + index);
}

export function correctOptionIndexes(question: AnswerShape): number[] {
  if (!isChoiceType(questionType(question))) return [];
  return answerLetters(question.correctAnswer).map(letterToIndex);
}

export function isCorrectOption(question: AnswerShape, index: number) {
  return correctOptionIndexes(question).includes(index);
}

export function answerAlternatives(answer: string) {
  return answer.split("|").map((part) => part.trim()).filter(Boolean);
}

export function parseNumber(value: string) {
  const cleaned = value.trim().replace(/,/g, "").replace(/\s+/g, "");
  if (!/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(cleaned)) return null;
  return Number(cleaned);
}

function normalizeText(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ").replace(/[.;]+$/, "");
}

// SECTION: Scoring
// Choice answers must match the full set of correct letters; numeric answers compare by value; text is case-insensitive.
export function isResponseCorrect(question: AnswerShape, response: string | undefined) {
  if (!response) return false;
  if (question.checkpoint === "fill") return normalizeStatement(response) === normalizeStatement(question.correctAnswer);
  if (question.checkpoint === "output") return normalizeOutput(response) === normalizeOutput(question.correctAnswer);
  const type = questionType(question);
  if (isChoiceType(type)) {
    const expected = normalizeChoiceAnswer(question.correctAnswer);
    return Boolean(expected) && normalizeChoiceAnswer(response) === expected;
  }
  if (type === "numeric") {
    const given = parseNumber(response);
    if (given === null) return false;
    return answerAlternatives(question.correctAnswer).some((alternative) => {
      const expected = parseNumber(alternative);
      return expected !== null && Math.abs(expected - given) <= Math.max(1e-9, Math.abs(expected) * 1e-9);
    });
  }
  return answerAlternatives(question.correctAnswer).some((alternative) => normalizeText(alternative) === normalizeText(response));
}

// Toggles one letter in a pending multiple-choice response, keeping the letters sorted.
export function toggleResponseLetter(response: string, letter: string) {
  const letters = answerLetters(response);
  const next = letters.includes(letter) ? letters.filter((item) => item !== letter) : [...letters, letter];
  return next.sort().join(",");
}

// SECTION: Display helpers
export function formatCorrectAnswer(question: AnswerShape) {
  if (question.checkpoint) return question.correctAnswer;
  const type = questionType(question);
  if (isChoiceType(type)) return answerLetters(question.correctAnswer).join(", ");
  return answerAlternatives(question.correctAnswer).join(" or ");
}

// Letter plus option text for choice questions ("A: stack."), or the expected value otherwise.
export function describeCorrectAnswer(question: AnswerShape) {
  const type = questionType(question);
  if (!isChoiceType(type)) return formatCorrectAnswer(question);
  return correctOptionIndexes(question)
    .map((index) => `${indexToLetter(index)}: ${question.options[index] ?? ""}`)
    .join("\n");
}

export function correctOptionText(question: AnswerShape) {
  const type = questionType(question);
  if (!isChoiceType(type)) return formatCorrectAnswer(question);
  return correctOptionIndexes(question).map((index) => question.options[index] ?? "").join(" | ");
}

export function typeLabel(type: QuestionType) {
  if (type === "multiple") return "Select all that apply";
  if (type === "numeric") return "Numeric answer";
  if (type === "text") return "Short answer";
  return "Single answer";
}

export function isWebImage(value: string) {
  return /^(https?:\/\/|data:image\/)/i.test(value.trim());
}
