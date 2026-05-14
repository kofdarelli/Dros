// SECTION: Shared domain types
// These types describe the persisted question-bank data used across the app.
export type Difficulty = "Easy" | "Medium" | "Hard";

export type ImportStatus = "valid" | "warning" | "error";

// SECTION: Question import models
// ParsedQuestion is raw parser output; ImportRow adds validation status and issues.
export type ParsedQuestion = {
  id: string;
  title?: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation: string;
  topic: string;
  difficulty: Difficulty;
  source?: string;
  tags?: string[];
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
  note?: string;
  lastReviewedAt?: string;
};
