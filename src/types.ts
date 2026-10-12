// SECTION: Shared domain types
// These types describe the persisted question-bank data used across the app.
export type Difficulty = "Easy" | "Medium" | "Hard";

export type ImportStatus = "valid" | "warning" | "error";

// single: one correct option · multiple: select all that apply · numeric/text: typed answer, no options.
export type QuestionType = "single" | "multiple" | "numeric" | "text";

// SECTION: Question import models
// ParsedQuestion is raw parser output; ImportRow adds validation status and issues.
export type ParsedQuestion = {
  id: string;
  title?: string;
  type?: QuestionType;
  checkpoint?: "fill" | "line" | "output";
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  topic: string;
  difficulty: Difficulty;
  source?: string;
  tags?: string[];
  image?: string;
  // Shown as a "verify" badge when the marked answer is disputed or uncertain.
  verifyNote?: string;
  // Parser-level problems (unknown type, unrecognized difficulty) merged into validation issues.
  parseIssues?: string[];
};

export type ImportRow = ParsedQuestion & {
  status: ImportStatus;
  issues: string[];
};

// SECTION: Organization models
// Course projects group banks, and banks aggregate question counts and study metrics.
export type QuestionBank = {
  id: string;
  projectId: string;
  name: string;
  description: string;
  questions: number;
  lastStudied: string;
  accuracy: number;
  due: number;
  newQuestions: number;
  source: string;
};

export type CourseProject = {
  id: string;
  name: string;
  courseCode: string;
  term: string;
  color: string;
};

export type WeakTopic = {
  topic: string;
  accuracy: number;
  missed: number;
  averageTime: number;
  status: "Weak" | "Slow" | "Stable" | "Strong";
};

// SECTION: Study question model
// StudyQuestion extends parsed content with practice history, scheduling, and notes.
export type StudyQuestion = ParsedQuestion & {
  bankId: string;
  timesWrong: number;
  timesSeen: number;
  dueToday: boolean;
  guessed: boolean;
  averageTime: number;
  favorite?: boolean;
  // Set for questions added through an import, so "roll back imports" can find them.
  imported?: boolean;
  note?: string;
  lastReviewedAt?: string;
};
