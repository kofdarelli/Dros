// SECTION: Importer and answer-model tests
// Run with `npm test`. esbuild bundles this file so the extensionless TypeScript imports resolve.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { isResponseCorrect, normalizeChoiceAnswer, toggleResponseLetter } from "../src/answers";
import { buildGiftExport } from "../src/exporters";
import { cleanMultiline, parseImport } from "../src/importers";

const header = "question,option_a,option_b,option_c,option_d,option_e,option_f,correct_answer,explanation,topic,difficulty,type,source,tags,verify_note";
const csv = (...rows: string[]) => [header, ...rows].join("\n");

test("C code keeps \\n escapes and indentation", () => {
  const [row] = parseImport("q.csv", csv(
    '"int main() {\n    printf(""Fetna\\n"");\n    fork();\n}",2,4,8,16,,,C,Each fork doubles.,fork(),Medium,,,,',
  ));
  assert.equal(row.question, 'int main() {\n    printf("Fetna\\n");\n    fork();\n}');
  assert.equal(row.status, "valid");
});

test("multi-line options keep their line breaks", () => {
  const [row] = parseImport("q.csv", csv('Output?,"Fetna\nHitan!!","Hitan!!\nFetna",,,,,A,Order is fixed.,fork(),Easy,,,,'));
  assert.deepEqual(row.options, ["Fetna\nHitan!!", "Hitan!!\nFetna"]);
});

test("literal \\n becomes a line break only outside string literals in single-line text", () => {
  assert.equal(cleanMultiline("Line one\\nLine two"), "Line one\nLine two");
  assert.equal(cleanMultiline('What does printf("a\\n") print?'), 'What does printf("a\\n") print?');
  assert.equal(cleanMultiline("It's the process's stack\\nNext line"), "It's the process's stack\nNext line");
});

test("topics keep their casing", () => {
  const rows = parseImport("q.csv", csv(
    "Q1,a,b,,,,,A,x,IPC,Easy,,,,",
    "Q2,a,b,,,,,A,x,fork() and wait(),Easy,,,,",
  ));
  assert.deepEqual(rows.map((row) => row.topic), ["IPC", "fork() and wait()"]);
});

test("unrecognized or missing difficulty is a warning, not silent", () => {
  const [typo, missing] = parseImport("q.csv", csv("Q1,a,b,,,,,A,x,T,Hrad,,,,", "Q2,a,b,,,,,A,x,T,,,,,"));
  assert.equal(typo.status, "warning");
  assert.match(typo.issues.join(), /Difficulty "Hrad" not recognized/);
  assert.match(missing.issues.join(), /Missing difficulty/);
});

test("select-all answers accept several spellings and infer the type", () => {
  const rows = parseImport("q.csv", csv(
    "Q1,a,b,c,d,,,\"A,C\",x,T,Easy,,,,",
    "Q2,a,b,c,d,,,AC,x,T,Easy,multiple,,,",
    "Q3,a,b,c,d,,,a; c,x,T,Easy,,,,",
  ));
  for (const row of rows) {
    assert.equal(row.type, "multiple");
    assert.equal(row.correctAnswer, "A,C");
    assert.equal(row.status, "valid");
  }
  assert.equal(isResponseCorrect(rows[0], "C,A"), true);
  assert.equal(isResponseCorrect(rows[0], "A"), false);
});

test("five and six options are kept; letters beyond the options are errors", () => {
  const [six, bad] = parseImport("q.csv", csv("Q,a,b,c,d,e,f,F,x,T,Easy,,,,", "Q,a,b,,,,,D,x,T,Easy,,,,"));
  assert.equal(six.options.length, 6);
  assert.equal(six.status, "valid");
  assert.equal(bad.status, "error");
});

test("numeric and text questions need no options", () => {
  const [numeric, text, badNumber] = parseImport("q.csv", csv(
    "What does it print?,,,,,,,55,counter starts at 5.,fork(),Easy,,,,",
    "Command to decompress the kernel?,,,,,,,tar|tar -xf,tar extracts archives.,Linux,Easy,text,,,",
    "How many?,,,,,,,six,x,T,Easy,numeric,,,",
  ));
  assert.equal(numeric.type, "numeric");
  assert.equal(numeric.status, "valid");
  assert.equal(isResponseCorrect(numeric, " 55 "), true);
  assert.equal(isResponseCorrect(numeric, "55.0"), true);
  assert.equal(isResponseCorrect(numeric, "56"), false);
  assert.equal(text.type, "text");
  assert.equal(isResponseCorrect(text, "TAR -xf"), true);
  assert.equal(badNumber.status, "error");
});

test("source, tags, image and verify note columns are read", () => {
  const [row] = parseImport("q.csv", csv(
    "Q,a,b,,,,,B,x,T,Easy,single,\"Quiz 1, Khabbaz, Fall 2025-26\",exam; khabbaz,The key may be wrong.",
  ));
  assert.equal(row.source, "Quiz 1, Khabbaz, Fall 2025-26");
  assert.deepEqual(row.tags, ["exam", "khabbaz"]);
  assert.equal(row.verifyNote, "The key may be wrong.");
});

test("comment rows are skipped but #include questions are kept", () => {
  const rows = parseImport("q.csv", csv(
    '"#include <stdio.h>\nint main() {}",yes,no,,,,,A,It compiles.,C,Easy,,,,',
    "# Skipped Q4: matching question, Q12: drawing",
  ));
  assert.equal(rows.length, 1);
  assert.match(rows[0].question, /^#include/);
});

test("image must be a web address", () => {
  const [row] = parseImport("q.json", JSON.stringify([{ question: "Q", options: ["a", "b"], answer: "A", explanation: "x", topic: "T", difficulty: "Easy", image: "diagram.png" }]));
  assert.match(row.issues.join(), /Image must be a web address/);
});

test("JSON accepts answer arrays and option_e", () => {
  const [row] = parseImport("q.json", JSON.stringify([{ question: "Q", option_a: "a", option_b: "b", option_c: "c", option_d: "d", option_e: "e", correctAnswer: ["E", "A"], explanation: "x", topic: "T", difficulty: "Hard" }]));
  assert.equal(row.correctAnswer, "A,E");
  assert.equal(row.type, "multiple");
  assert.equal(row.options.length, 5);
});

test("GIFT: weighted select-all, true/false, numeric, short answer, escaped braces", () => {
  const rows = parseImport("q.gift", [
    "::Multi::Pick two {\n~%50%Alpha\n~%50%Beta\n~%-100%Gamma\n}",
    "::TF::The kernel runs in kernel mode. {T}",
    "::Num::What does it print? {#55}",
    "::Short::Command to list files? {=ls =ls -l}",
    "::Code::What prints? int main() \\{ return 0; \\} {\n=Nothing\n~Zero\n}",
  ].join("\n\n"));
  assert.equal(rows[0].correctAnswer, "A,B");
  assert.equal(rows[0].type, "multiple");
  assert.deepEqual(rows[1].options, ["True", "False"]);
  assert.equal(rows[1].correctAnswer, "A");
  assert.equal(rows[2].type, "numeric");
  assert.equal(rows[2].correctAnswer, "55");
  assert.equal(rows[3].type, "text");
  assert.equal(rows[3].correctAnswer, "ls|ls -l");
  assert.equal(rows[4].question, "What prints? int main() { return 0; }");
  assert.equal(rows[4].correctAnswer, "A");
});

test("GIFT export round-trips code, multi-line options and every question type", () => {
  const original = parseImport("q.csv", csv(
    '"Output?\nint main() {\n    printf(""a\\n""); // x = {1}\n}","a\nb","b\na",,,,,A,"First line\nsecond line",fork(),Easy,,,,',
    "Pick IPC,Pipes,Polling,Sockets,,,,\"A,C\",Polling is not IPC.,IPC,Easy,,,,",
    "How many?,,,,,,,55|55.0,x,T,Easy,numeric,,,",
    "Decompress?,,,,,,,tar|tar -xf,x,Linux,Easy,text,,,",
  ));
  const again = parseImport("q.gift", buildGiftExport(original));
  assert.equal(again.length, original.length);
  again.forEach((row, index) => {
    assert.equal(row.question, original[index].question);
    assert.deepEqual(row.options, original[index].options);
    assert.equal(row.correctAnswer, original[index].correctAnswer);
    assert.equal(row.type, original[index].type);
    assert.equal(row.explanation, original[index].explanation);
  });
});

test("plain text with several answers and metadata", () => {
  const [row] = parseImport("q.txt", "1. Which are IPC methods?\nA. Pipes\nB. Shared memory\nC. Polling\nAnswer: A, B\nExplanation: Polling is not IPC.\nTopic: IPC\nDifficulty: Easy\nSource: Quiz 1");
  assert.equal(row.correctAnswer, "A,B");
  assert.equal(row.source, "Quiz 1");
  assert.equal(row.topic, "IPC");
});

test("answer helpers", () => {
  assert.equal(normalizeChoiceAnswer("c and a"), "A,C");
  assert.equal(toggleResponseLetter("A,C", "B"), "A,B,C");
  assert.equal(toggleResponseLetter("A,C", "A"), "C");
});

// The CMPS 240 Quiz 1 CSV that exposed these bugs, when it exists on this machine.
const quiz1 = `${process.env.HOME}/OneDrive/UNIVERSIDAD/CMPS/240/Previouses/Quiz1/Quiz1_study_questions.csv`;
test("real Quiz 1 CSV imports with code intact", { skip: !existsSync(quiz1) }, () => {
  const rows = parseImport("quiz1.csv", readFileSync(quiz1, "utf8"));
  assert.equal(rows.length, 37);
  assert.equal(rows.filter((row) => row.status === "error").length, 0);
  const fetna = rows.find((row) => row.question.includes("Fetna"))!;
  assert.match(fetna.question, /printf\("Fetna\\n"\);/);
  assert.match(fetna.question, /\n    fork\(\);/);
  assert.equal(fetna.options[0].split("\n").length, 10);
  assert.ok(rows.some((row) => row.topic === "IPC"));
});
