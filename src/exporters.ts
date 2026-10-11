import { correctOptionIndexes, isCorrectOption, questionType } from "./answers";
import type { ParsedQuestion } from "./types";

// SECTION: Moodle GIFT export
// Kept outside App.tsx so tests can export and re-import the same questions.
export function buildGiftExport(questions: ParsedQuestion[]) {
  return questions
    .map((question, questionIndex) => {
      const title = giftSafeText(question.title || `${question.topic || "Question"} ${questionIndex + 1}`);
      const type = questionType(question);
      const correctCount = correctOptionIndexes(question).length;
      // Moodle GIFT: "=" marks the single right answer; select-all questions use positive/negative weights.
      const options =
        type === "numeric"
          ? `#${question.correctAnswer.split("|").length > 1 ? question.correctAnswer.split("|").map((value) => `=${giftSafeText(value)}`).join(" ") : giftSafeText(question.correctAnswer)}`
          : type === "text"
            ? question.correctAnswer.split("|").map((value) => `=${giftSafeText(value)}`).join("\n")
            : question.options
                .map((option, optionIndex) => {
                  const correct = isCorrectOption(question, optionIndex);
                  const prefix =
                    type === "multiple"
                      ? `~%${correct ? formatGiftWeight(100 / correctCount) : "-100"}%`
                      : correct
                        ? "="
                        : "~";
                  return `${prefix}${giftLineText(option)}`;
                })
                .join("\n");
      const explanation = question.explanation ? `\n####${giftLineText(question.explanation)}` : "";
      return `::${title}::${giftSafeText(question.question)} {\n${options}${explanation}\n}`;
    })
    .join("\n\n");
}

function formatGiftWeight(value: number) {
  return String(Math.round(value * 100000) / 100000);
}

// GIFT reserves ~ = # { } : so they are backslash-escaped; the importer reverses this.
function giftSafeText(value: string) {
  return value.trim().replace(/([~=#{}:\\])/g, "\\$1");
}

// Answers and feedback sit on one GIFT line, so their line breaks become the GIFT "\n" escape.
function giftLineText(value: string) {
  return giftSafeText(value).replace(/\r?\n/g, "\\n");
}
