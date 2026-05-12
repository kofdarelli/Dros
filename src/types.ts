export type Difficulty = "Easy" | "Medium" | "Hard";

export type ImportStatus = "valid" | "warning" | "error";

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
