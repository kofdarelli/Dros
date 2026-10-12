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

// SECTION: Code checkpoint scoring and conservative visual models
import { learningModel, roundRobin, normalizeStatement } from "../src/codeLearning";
const codeQuestion = (checkpoint: "fill" | "line" | "output", answer: string, code = 'int main() {\n  ___\n  return 0;\n}') => ({ checkpoint, correctAnswer: answer, type: checkpoint === "line" ? "numeric" : "text", question: `Complete the code.\n\`\`\`c\n${code}\n\`\`\``, explanation: "Explanation.", topic: "IPC", difficulty: "Easy", options: [] });

test("statement scoring preserves identifiers, operators, quoted spaces, and literal pipes", () => {
  const q = codeQuestion("fill", 'int fd = x || y;');
  assert.equal(isResponseCorrect(q as any, 'int  fd=x||y;'), true);
  assert.equal(isResponseCorrect(q as any, 'intfd=x||y;'), false);
  assert.equal(isResponseCorrect(q as any, 'int fd=x| |y;'), false);
  assert.equal(isResponseCorrect(q as any, 'int FD=x||y;'), false);
  assert.notEqual(normalizeStatement('printf("a b");'), normalizeStatement('printf("ab");'));
});
test("output scoring keeps case, spaces and line order, with optional final newline", () => {
  const q = codeQuestion("output", ' A|B\nHi');
  assert.equal(isResponseCorrect(q as any, ' A|B\r\nHi\n'), true);
  for (const wrong of ['A|B\nHi', ' A|B\nhi', 'Hi\n A|B', ' A|B Hi']) assert.equal(isResponseCorrect(q as any, wrong), false);
});
test("JSON and CSV preserve checkpoint metadata and multiline output", () => {
  const q = codeQuestion("output", ' A|B\nHi\n');
  const [json] = parseImport('q.json', JSON.stringify([q]));
  assert.equal(json.status, 'valid'); assert.equal(json.correctAnswer, q.correctAnswer); assert.equal(json.checkpoint, 'output');
  const columns = ['question', 'correct_answer', 'type', 'checkpoint', 'topic', 'difficulty', 'explanation'];
  const values = [q.question,q.correctAnswer,q.type,q.checkpoint,q.topic,q.difficulty,q.explanation];
  const [csv] = parseImport('q.csv', columns.join(',')+'\n'+values.map(v=>'"'+v.replace(/"/g,'""')+'"').join(','));
  assert.equal(csv.status, 'valid'); assert.equal(csv.correctAnswer,q.correctAnswer); assert.equal(csv.checkpoint,'output');
});
test("invalid checkpoint shape blocks import", () => {
  const cases = [ {...codeQuestion('fill','x;'), checkpoint:'unknown'}, codeQuestion('fill','x;','int main() {\n return 0;\n}'), codeQuestion('line','99'), {...codeQuestion('output','Hi'),type:'single',options:['Hi','Bye'],correctAnswer:'A'}, codeQuestion('fill','x;','int main() {\n ___\n ___\n}') ];
  for (const q of cases) assert.equal(parseImport('q.json',JSON.stringify([q]))[0].status, 'error');
});
test("Round Robin tracks arrivals, idle gaps, completion, and waiting time", () => {
  const rr = roundRobin([{id:'P1',arrival:0,burst:10},{id:'P2',arrival:2,burst:3}],4)!;
  assert.deepEqual(rr.slices,[{id:'P1',start:0,end:4},{id:'P2',start:4,end:7},{id:'P1',start:7,end:11},{id:'P1',start:11,end:13}]);
  assert.deepEqual(rr.processes.map(p=>p.waiting),[3,2]);
  assert.equal(roundRobin([{id:'P1',arrival:5,burst:1}],1)!.slices[0].start,5);
  assert.equal(roundRobin([{id:'P1',arrival:0,burst:0}],1),undefined);
  assert.equal(roundRobin([{id:'P1',arrival:0,burst:1}],0),undefined);
});
test("visual inference refuses branching, early returns, and loops for exact fork counts", () => {
  const q = (code:string) => ({ question:'```c\n'+code+'\n```' });
  const model = learningModel(q('int main() {\n fork();\n fork();\n printf("Hi\\n");\n return 0;\n}'))!;
  assert.equal(model.kind,'fork');
  if(model.kind==='fork') assert.equal(model.steps.at(-1)!.printed!.count,4);
  for(const code of ['int main() {\n if (fork()) { fork(); }\n}', 'int main() {\n for (;;) fork();\n}', 'int main() {\n return 0;\n fork();\n}']) assert.equal(learningModel(q(code)),undefined);
  assert.equal(learningModel({question:'Round Robin P1=(0,10), P2=(2,3), quantum 4'})?.kind,'rr');
  assert.equal(learningModel(q('int main() {\n int fd[2];\n pipe(fd);\n}'))?.kind,'pipe');
});


test("output scoring preserves an intentional trailing blank line", () => {
  const q = codeQuestion("output", "Hi\n\n");
  assert.equal(isResponseCorrect(q as any, "Hi\n"), false);
  assert.equal(isResponseCorrect(q as any, "Hi\n\n"), true);
});
test("real RR questions produce the worked schedule, including mathematical q", () => {
  const a = learningModel({question:"Four processes arriving in a batch at time 𝑡 = 0, have equal burst lengths for 4 time units. If executing under RR with 𝑞 = 1, when does the first finish?"})!;
  assert.equal(a.kind,"rr"); if(a.kind === "rr") assert.equal(a.processes[0].finish,13);
  const b = learningModel({question:"Processes (arrival ms, burst ms): P1=(0,10), P2=(2,3), P3=(3,5), P4=(7,6), P5=(8,4). Use RR quantum 4."})!;
  assert.equal(b.kind,"rr"); if(b.kind === "rr") assert.deepEqual(b.processes.map(p=>p.waiting),[16,2,16,15,11]);
  assert.equal(learningModel({question:'```c\nint main() {\n printf("pipe(fd) fork()");\n}\n```'}),undefined);
});


import { planQuestionUpdates, applyQuestionUpdates } from "../src/questionUpdates";
import type { StudyQuestion } from "../src/types";
const updateOriginal: StudyQuestion = { id:"q1", bankId:"bank1", question:"Original question?", type:"single", options:["Yes","No"], correctAnswer:"A", explanation:"Old explanation.", topic:"IPC", difficulty:"Easy", timesSeen:7, timesWrong:2, guessed:true, dueToday:true, averageTime:8, note:"My notes", favorite:true, lastReviewedAt:"2026-10-12" };
const updateRecord = { id:"q1", bankId:"bank1", expectedQuestion:"Original question?", content:{ question:"Improved question?", type:"numeric", options:[], correctAnswer:"2", explanation:"Improved explanation.", topic:"IPC", difficulty:"Easy", checkpoint:null } };
const updateFile = (updates:unknown[]) => JSON.stringify({app:"Dros",kind:"question-content-update",version:1,updates});
test("in-place question updates preserve identities, study history, notes, and favorites", () => {
  const plan=planQuestionUpdates(updateFile([updateRecord]),[updateOriginal]);assert.deepEqual(plan.issues,[]);
  const [updated]=applyQuestionUpdates([updateOriginal],plan);
  assert.equal(updated.question,"Improved question?");assert.equal(updated.type,"numeric");
  for(const k of ["id","bankId","timesSeen","timesWrong","guessed","dueToday","averageTime","note","favorite","lastReviewedAt"] as const) assert.equal(updated[k],updateOriginal[k]);
  assert.equal(planQuestionUpdates(updateFile([updateRecord]),[updated]).unchanged,1);
});
test("updates reject wrong banks, unknown IDs, conflicting edits, duplicates, and malformed content", () => {
  for(const records of [[{...updateRecord,bankId:"other"}],[{...updateRecord,id:"other"}],[{...updateRecord,expectedQuestion:"Outdated question?"}],[updateRecord,updateRecord],[{...updateRecord,content:{...updateRecord.content,checkpoint:"line",correctAnswer:"99"}}],[{...updateRecord,content:{...updateRecord.content,tags:[{}]}}]]) {
    const plan=planQuestionUpdates(updateFile(records),[updateOriginal]);assert(plan.issues.length>0);assert.throws(()=>applyQuestionUpdates([updateOriginal],plan));
  }
});
test("content files cannot overwrite question identity or private study fields", () => {
  const plan=planQuestionUpdates(updateFile([{...updateRecord,content:{...updateRecord.content,id:"evil",bankId:"evil",timesSeen:0,note:"overwrite"}}]),[updateOriginal]);
  const [updated]=applyQuestionUpdates([updateOriginal],plan);assert.equal(updated.id,"q1");assert.equal(updated.timesSeen,7);assert.equal(updated.note,"My notes");
});
test("updates are rechecked if the bank changes after preview", () => {
  const plan=planQuestionUpdates(updateFile([updateRecord]),[updateOriginal]);
  assert.throws(()=>applyQuestionUpdates([{...updateOriginal,question:"Edited since preview"}],plan));
  const [updated]=applyQuestionUpdates([{...updateOriginal,timesSeen:8}],plan);assert.equal(updated.timesSeen,8);
});
