import { useEffect, useMemo, useState, type DragEvent } from "react";
import {
  banks as initialBanks,
  aiPromptTemplate,
  courseProjects as initialCourseProjects,
  exportFormats,
  csvTemplate,
  giftTemplate,
  studyQuestions as initialStudyQuestions,
} from "./data";
import { parseImport } from "./importers";
import { loadStoredValues, saveStoredValue } from "./localDatabase";
import type { CourseProject, Difficulty, ImportRow, QuestionBank, StudyQuestion } from "./types";

// SECTION: View and state models
// These local types describe UI-only state that is not part of the shared domain model.
type Page =
  | "Dashboard"
  | "Import"
  | "Banks"
  | "Practice"
  | "Review"
  | "Analytics"
  | "Notebook"
  | "Calendar"
  | "Flashcards"
  | "Editor"
  | "Tools"
  | "Settings";
type QuizMode = "Practice" | "Timed Exam" | "Weakness" | "Due Review";
type BankDraft = {
  name: string;
  description: string;
  source: string;
  projectId: string;
};
type ProjectDraft = {
  name: string;
  courseCode: string;
  term: string;
};
type EditorDraft = {
  question: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctAnswer: string;
  explanation: string;
  topic: string;
  difficulty: Difficulty;
  tags: string;
};
type SessionSummary = {
  id: string;
  date: string;
  answered: number;
  correct: number;
  score: number;
  mode: QuizMode;
};
type VersionEntry = {
  version: string;
  change: string;
  author: string;
  date: string;
};
type ShareTarget = {
  group: string;
  access: string;
  decks: number;
};
type AppStats = {
  questionsStudied: number;
  currentAccuracy: number;
  dueToday: number;
  repeatedMistakes: number;
};
type WeakTopicView = {
  topic: string;
  accuracy: number;
  missed: number;
  averageTime: number;
  status: "Weak" | "Slow" | "Stable" | "Strong";
};
type SmartFilterView = {
  name: string;
  rule: string;
  matches: number;
};
type FolderView = {
  name: string;
  decks: number;
  questions: number;
  visibility: string;
};
type CalendarDayView = {
  date: string;
  due: number;
  completed: number;
  focus: string;
  streak: boolean;
};
type DuplicateCandidate = {
  id: string;
  leftId: string;
  rightId: string;
  left: string;
  right: string;
  match: number;
  reason: string;
};
type ExamConfig = {
  questions: number;
  timeLimit: number;
  topicMix: string;
  difficultyMix: string;
  randomizeQuestions: boolean;
  randomizeOptions: boolean;
  hideExplanations: boolean;
};
type ActiveExamTimer = {
  endsAt: number;
  totalSeconds: number;
};

// SECTION: Navigation and persistence configuration
// Navigation labels drive page routing, and storage keys map React state into browser storage.
const navItems: Page[] = [
  "Dashboard",
  "Import",
  "Banks",
  "Practice",
  "Review",
  "Analytics",
  "Notebook",
  "Calendar",
  "Flashcards",
  "Editor",
  "Tools",
  "Settings",
];
const difficulties: Array<Difficulty | "Any"> = ["Any", "Easy", "Medium", "Hard"];
const storageKeys = {
  banks: "studyvault:banks",
  courseProjects: "studyvault:course-projects",
  dailyReminder: "studyvault:daily-reminder",
  darkMode: "studyvault:dark-mode",
  dismissedDuplicates: "studyvault:dismissed-duplicates",
  editorDraft: "studyvault:editor-draft",
  examConfig: "studyvault:exam-config",
  flashcardIndex: "studyvault:flashcard-index",
  includeDue: "studyvault:include-due",
  includeIncorrect: "studyvault:include-incorrect",
  includeUnseen: "studyvault:include-unseen",
  importRows: "studyvault:import-rows",
  offlineEnabled: "studyvault:offline-enabled",
  preserveAllAbove: "studyvault:preserve-all-above",
  questionCount: "studyvault:question-count",
  questions: "studyvault:questions",
  quizMode: "studyvault:quiz-mode",
  randomizeOptions: "studyvault:randomize-options",
  searchTerm: "studyvault:search-term",
  selectedBank: "studyvault:selected-bank",
  selectedDifficulty: "studyvault:selected-difficulty",
  selectedProjectId: "studyvault:selected-project",
  selectedTopic: "studyvault:selected-topic",
  sessionHistory: "studyvault:session-history",
  shareTargets: "studyvault:share-targets",
  tutorMode: "studyvault:tutor-mode",
  versionHistory: "studyvault:version-history",
};

// SECTION: App boot helpers
// Reads the requested page from the URL when the app first mounts.
function getInitialPage(): Page {
  if (typeof window === "undefined") return "Dashboard";
  const requested = new URLSearchParams(window.location.search).get("page");
  return navItems.includes(requested as Page) ? (requested as Page) : "Dashboard";
}

// SECTION: App composition and state orchestration
// Owns persisted state, derived data, workflow actions, and page-level routing.
function App() {
  // SECTION: Root app state
  // These values represent the local study database and the active UI controls.
  const [activePage, setActivePage] = useState<Page>(() => getInitialPage());
  const [databaseLoaded, setDatabaseLoaded] = useState(false);
  const [bankList, setBankList] = useState<QuestionBank[]>(initialBanks);
  const [courseProjectList, setCourseProjectList] = useState<CourseProject[]>(initialCourseProjects);
  const [questionList, setQuestionList] = useState<StudyQuestion[]>(initialStudyQuestions);
  const [selectedProjectId, setSelectedProjectId] = useState("all");
  const [bankCreatorOpen, setBankCreatorOpen] = useState(false);
  const [importRows, setImportRows] = useState<ImportRow[]>([]);
  const [selectedBank, setSelectedBank] = useState("all");
  const [selectedTopic, setSelectedTopic] = useState("All topics");
  const [selectedDifficulty, setSelectedDifficulty] = useState<Difficulty | "Any">("Any");
  const [questionCount, setQuestionCount] = useState(20);
  const [quizMode, setQuizMode] = useState<QuizMode>("Practice");
  const [includeIncorrect, setIncludeIncorrect] = useState(true);
  const [includeUnseen, setIncludeUnseen] = useState(false);
  const [includeDue, setIncludeDue] = useState(true);
  const [activeQuiz, setActiveQuiz] = useState<StudyQuestion[] | null>(null);
  const [quizIndex, setQuizIndex] = useState(0);
  const [activeExamTimer, setActiveExamTimer] = useState<ActiveExamTimer | null>(null);
  const [examSecondsRemaining, setExamSecondsRemaining] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [flags, setFlags] = useState<Record<string, boolean>>({});
  const [guesses, setGuesses] = useState<Record<string, boolean>>({});
  const [searchTerm, setSearchTerm] = useState("");
  const [flashcardIndex, setFlashcardIndex] = useState(0);
  const [flashcardRevealed, setFlashcardRevealed] = useState(false);
  const [activeSmartFilter, setActiveSmartFilter] = useState("");
  const [exportMessage, setExportMessage] = useState("No export prepared yet.");
  const [offlineEnabled, setOfflineEnabled] = useState(true);
  const [darkMode, setDarkMode] = useState(false);
  const [randomizeOptions, setRandomizeOptions] = useState(true);
  const [preserveAllAbove, setPreserveAllAbove] = useState(true);
  const [tutorMode, setTutorMode] = useState(false);
  const [dailyReminder, setDailyReminder] = useState(false);
  const [sessionHistory, setSessionHistory] = useState<SessionSummary[]>([]);
  const [versionHistory, setVersionHistory] = useState<VersionEntry[]>([]);
  const [shareTargets, setShareTargets] = useState<ShareTarget[]>([]);
  const [dismissedDuplicates, setDismissedDuplicates] = useState<string[]>([]);
  const [examConfig, setExamConfig] = useState<ExamConfig>(defaultExamConfig);
  const [editorDraft, setEditorDraft] = useState<EditorDraft>(defaultEditorDraft);

  // SECTION: Browser storage hydration
  // Loads saved app state once, then falls back to seed data if persistence is unavailable.
  useEffect(() => {
    let cancelled = false;

    loadStoredValues(storageKeys)
      .then((stored) => {
        if (cancelled) return;

        setBankList(readDatabaseValue(stored.banks, initialBanks));
        setCourseProjectList(readDatabaseValue(stored.courseProjects, initialCourseProjects));
        setQuestionList(readDatabaseValue(stored.questions, initialStudyQuestions));
        setImportRows(readDatabaseValue(stored.importRows, []));
        setSelectedProjectId(readDatabaseValue(stored.selectedProjectId, "all"));
        setSelectedBank(readDatabaseValue(stored.selectedBank, "all"));
        setSelectedTopic(readDatabaseValue(stored.selectedTopic, "All topics"));
        setSelectedDifficulty(readDatabaseValue(stored.selectedDifficulty, "Any"));
        setQuestionCount(readDatabaseValue(stored.questionCount, 20));
        setQuizMode(readDatabaseValue(stored.quizMode, "Practice"));
        setIncludeIncorrect(readDatabaseValue(stored.includeIncorrect, true));
        setIncludeUnseen(readDatabaseValue(stored.includeUnseen, false));
        setIncludeDue(readDatabaseValue(stored.includeDue, true));
        setFlashcardIndex(readDatabaseValue(stored.flashcardIndex, 0));
        setSearchTerm(readDatabaseValue(stored.searchTerm, ""));
        setOfflineEnabled(readDatabaseValue(stored.offlineEnabled, true));
        setDarkMode(readDatabaseValue(stored.darkMode, false));
        setRandomizeOptions(readDatabaseValue(stored.randomizeOptions, true));
        setPreserveAllAbove(readDatabaseValue(stored.preserveAllAbove, true));
        setTutorMode(readDatabaseValue(stored.tutorMode, false));
        setDailyReminder(readDatabaseValue(stored.dailyReminder, false));
        setSessionHistory(readDatabaseValue(stored.sessionHistory, []));
        setVersionHistory(readDatabaseValue(stored.versionHistory, []));
        setShareTargets(readDatabaseValue(stored.shareTargets, []));
        setDismissedDuplicates(readDatabaseValue(stored.dismissedDuplicates, []));
        setExamConfig(readDatabaseValue(stored.examConfig, defaultExamConfig()));
        setEditorDraft(readDatabaseValue(stored.editorDraft, defaultEditorDraft()));
      })
      .catch(() => {
        if (cancelled) return;
        setBankList(initialBanks);
        setCourseProjectList(initialCourseProjects);
        setQuestionList(initialStudyQuestions);
      })
      .finally(() => {
        if (!cancelled) setDatabaseLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // SECTION: Browser storage persistence
  // Persists each user-editable state slice after the initial database load completes.
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.banks, bankList), [databaseLoaded, bankList]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.courseProjects, courseProjectList), [databaseLoaded, courseProjectList]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.importRows, importRows), [databaseLoaded, importRows]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.questions, questionList), [databaseLoaded, questionList]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.editorDraft, editorDraft), [databaseLoaded, editorDraft]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.quizMode, quizMode), [databaseLoaded, quizMode]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.includeIncorrect, includeIncorrect), [databaseLoaded, includeIncorrect]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.includeUnseen, includeUnseen), [databaseLoaded, includeUnseen]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.includeDue, includeDue), [databaseLoaded, includeDue]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.flashcardIndex, flashcardIndex), [databaseLoaded, flashcardIndex]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.searchTerm, searchTerm), [databaseLoaded, searchTerm]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.offlineEnabled, offlineEnabled), [databaseLoaded, offlineEnabled]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.darkMode, darkMode), [databaseLoaded, darkMode]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.randomizeOptions, randomizeOptions), [databaseLoaded, randomizeOptions]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.preserveAllAbove, preserveAllAbove), [databaseLoaded, preserveAllAbove]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.tutorMode, tutorMode), [databaseLoaded, tutorMode]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.dailyReminder, dailyReminder), [databaseLoaded, dailyReminder]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.sessionHistory, sessionHistory), [databaseLoaded, sessionHistory]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.versionHistory, versionHistory), [databaseLoaded, versionHistory]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.shareTargets, shareTargets), [databaseLoaded, shareTargets]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.dismissedDuplicates, dismissedDuplicates), [
    databaseLoaded,
    dismissedDuplicates,
  ]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.examConfig, examConfig), [databaseLoaded, examConfig]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.selectedProjectId, selectedProjectId), [
    databaseLoaded,
    selectedProjectId,
  ]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.selectedBank, selectedBank), [databaseLoaded, selectedBank]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.selectedTopic, selectedTopic), [databaseLoaded, selectedTopic]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.selectedDifficulty, selectedDifficulty), [
    databaseLoaded,
    selectedDifficulty,
  ]);
  useEffect(() => persistDatabaseValue(databaseLoaded, storageKeys.questionCount, questionCount), [databaseLoaded, questionCount]);

  // SECTION: Derived view models
  // Memoized projections keep pages fast and centralize filtering, analytics, and summaries.
  const importSummary = useMemo(() => summarizeImport(importRows), [importRows]);
  const appStats = useMemo(() => summarizeQuestions(questionList, sessionHistory), [questionList, sessionHistory]);
  const weakTopicList = useMemo(() => deriveWeakTopics(questionList), [questionList]);
  const smartFilterList = useMemo(() => deriveSmartFilters(questionList), [questionList]);
  const folderList = useMemo(() => deriveFolders(courseProjectList, bankList), [bankList, courseProjectList]);
  const calendarDayList = useMemo(() => deriveCalendarDays(questionList), [questionList]);
  const duplicateCandidateList = useMemo(
    () => deriveDuplicateCandidates(questionList).filter((candidate) => !dismissedDuplicates.includes(candidate.id)),
    [dismissedDuplicates, questionList],
  );
  const topicOptions = useMemo(() => {
    return ["All topics", ...Array.from(new Set(questionList.map((question) => question.topic).filter(Boolean))).sort()];
  }, [questionList]);
  const visibleBanks = useMemo(() => {
    if (selectedProjectId === "all") return bankList;
    return bankList.filter((bank) => bank.projectId === selectedProjectId);
  }, [bankList, selectedProjectId]);
  const visibleBankIds = useMemo(() => new Set(visibleBanks.map((bank) => bank.id)), [visibleBanks]);
  const filteredQuestions = useMemo(() => {
    const normalizedQuery = searchTerm.trim().toLowerCase();
    return questionList.filter((question) => {
      if (selectedBank !== "all" && question.bankId !== selectedBank) return false;
      if (selectedBank === "all" && selectedProjectId !== "all" && !visibleBankIds.has(question.bankId)) return false;
      if (selectedTopic !== "All topics" && question.topic !== selectedTopic) return false;
      if (selectedDifficulty !== "Any" && question.difficulty !== selectedDifficulty) return false;
      if (
        normalizedQuery &&
        ![question.question, question.topic, question.explanation, ...(question.tags ?? [])]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery)
      ) {
        return false;
      }
      if (includeDue && !question.dueToday && quizMode === "Due Review") return false;
      if (includeIncorrect && quizMode === "Weakness" && question.timesWrong === 0) return false;
      if (includeUnseen && question.timesSeen > 0) return false;
      return true;
    });
  }, [
    includeDue,
    includeIncorrect,
    includeUnseen,
    questionList,
    quizMode,
    searchTerm,
    selectedBank,
    selectedDifficulty,
    selectedProjectId,
    selectedTopic,
    visibleBankIds,
  ]);

  // SECTION: Project and bank actions
  // Creates, selects, and updates the containers that questions belong to.
  const changeSelectedProject = (projectId: string) => {
    setSelectedProjectId(projectId);
    setSelectedBank("all");
  };

  const openBankCreator = () => {
    setBankCreatorOpen(true);
    setActivePage("Banks");
  };

  const createProject = (draft: ProjectDraft) => {
    const name = draft.name.trim();
    if (!name) return "";

    const id = makeUniqueId(name, courseProjectList.map((project) => project.id));
    const colors = ["#0f766e", "#2563eb", "#7c3aed", "#b45309", "#be123c", "#047857"];
    const newProject: CourseProject = {
      id,
      name,
      courseCode: draft.courseCode.trim() || "Course",
      term: draft.term.trim() || "Current term",
      color: colors[courseProjectList.length % colors.length],
    };

    setCourseProjectList((current) => [...current, newProject]);
    changeSelectedProject(id);
    return id;
  };

  const createBank = (draft: BankDraft) => {
    const name = draft.name.trim();
    if (!name || !draft.projectId) return;

    const id = makeUniqueId(name, bankList.map((bank) => bank.id));
    const newBank: QuestionBank = {
      id,
      projectId: draft.projectId,
      name,
      description: draft.description.trim() || "Manual question bank",
      questions: 0,
      lastStudied: "Not studied yet",
      accuracy: 0,
      due: 0,
      newQuestions: 0,
      source: draft.source.trim() || "Manual entry",
    };

    setBankList((current) => [...current, newBank]);
    setSelectedProjectId(draft.projectId);
    setSelectedBank(id);
    setBankCreatorOpen(false);
  };

  // SECTION: Import actions
  // Commits validated import rows into a selected bank and updates bank counts.
  const addImportedQuestionsToBank = (bankId: string) => {
    const bank = bankList.find((item) => item.id === bankId);
    if (!bank) return 0;

    const importableRows = importRows.filter((row) => row.status !== "error");
    if (!importableRows.length) return 0;

    const importedQuestions: StudyQuestion[] = importableRows.map((row, index) => ({
      ...row,
      id: makeUniqueId(
        `${bankId}-${row.id || index + 1}`,
        questionList.map((question) => question.id).concat(importableRows.slice(0, index).map((item) => `${bankId}-${item.id}`)),
      ),
      bankId,
      timesWrong: 0,
      timesSeen: 0,
      dueToday: false,
      guessed: false,
      averageTime: 0,
    }));

    setQuestionList((current) => [...current, ...importedQuestions]);
    setBankList((current) =>
      current.map((item) =>
        item.id === bankId
          ? {
              ...item,
              questions: item.questions + importedQuestions.length,
              newQuestions: item.newQuestions + importedQuestions.length,
              source: importableRows[0]?.source ?? item.source,
            }
          : item,
      ),
    );
    setSelectedBank(bankId);
    setSelectedProjectId(bank.projectId);
    return importedQuestions.length;
  };

  // SECTION: Question, quiz, and review actions
  // Keeps question metrics and bank aggregates in sync when studying or editing content.
  const updateQuestionsAndBanks = (updater: (current: StudyQuestion[]) => StudyQuestion[]) => {
    setQuestionList((current) => {
      const nextQuestions = updater(current);
      setBankList((currentBanks) => recalculateBanks(currentBanks, nextQuestions));
      return nextQuestions;
    });
  };

  const getQuizCandidates = (mode: QuizMode = quizMode) => {
    const normalizedQuery = searchTerm.trim().toLowerCase();
    return questionList.filter((question) => {
      if (selectedBank !== "all" && question.bankId !== selectedBank) return false;
      if (selectedBank === "all" && selectedProjectId !== "all" && !visibleBankIds.has(question.bankId)) return false;
      if (selectedTopic !== "All topics" && question.topic !== selectedTopic) return false;
      if (selectedDifficulty !== "Any" && question.difficulty !== selectedDifficulty) return false;
      if (
        normalizedQuery &&
        ![question.question, question.topic, question.explanation, ...(question.tags ?? [])]
          .join(" ")
          .toLowerCase()
          .includes(normalizedQuery)
      ) {
        return false;
      }
      if (includeDue && !question.dueToday && mode === "Due Review") return false;
      if (includeIncorrect && mode === "Weakness" && question.timesWrong === 0) return false;
      if (includeUnseen && question.timesSeen > 0) return false;
      return true;
    });
  };

  const startQuiz = (modeOverride: QuizMode = quizMode) => {
    const filtered = getQuizCandidates(modeOverride);
    const candidates = filtered.length ? filtered : questionList;
    if (!candidates.length) {
      setActiveQuiz(null);
      setActivePage("Practice");
      return;
    }
    setQuizMode(modeOverride);
    const ordered = shuffleItems(candidates);
    const selected = ordered.slice(0, Math.max(1, Math.min(questionCount, ordered.length)));
    setActiveQuiz(prepareSessionQuestions(selected, randomizeOptions, preserveAllAbove));
    setQuizIndex(0);
    if (modeOverride === "Timed Exam") {
      startExamTimer(examConfig.timeLimit);
    } else {
      clearExamTimer();
    }
    setAnswers({});
    setFlags({});
    setGuesses({});
    setActivePage("Practice");
  };

  const clearExamTimer = () => {
    setActiveExamTimer(null);
    setExamSecondsRemaining(0);
  };

  const startExamTimer = (timeLimitMinutes: number) => {
    const totalSeconds = Math.max(60, Math.round(timeLimitMinutes * 60));
    setActiveExamTimer({
      endsAt: Date.now() + totalSeconds * 1000,
      totalSeconds,
    });
    setExamSecondsRemaining(totalSeconds);
  };

  const endQuiz = (message?: string) => {
    if (activeQuiz) {
      const answered = activeQuiz.filter((question) => answers[question.id]);
      const correct = answered.filter((question) => answers[question.id] === question.correctAnswer).length;
      const score = answered.length ? Math.round((correct / answered.length) * 100) : 0;
      setSessionHistory((current) => [
        {
          id: makeUniqueId(`session-${new Date().toISOString()}`, current.map((session) => session.id)),
          date: formatShortDate(new Date()),
          answered: answered.length,
          correct,
          score,
          mode: quizMode,
        },
        ...current,
      ].slice(0, 20));
      if (message) setExportMessage(message);
    }
    setActiveQuiz(null);
    setQuizIndex(0);
    clearExamTimer();
    setActivePage("Dashboard");
  };

  useEffect(() => {
    if (!activeQuiz || quizMode !== "Timed Exam" || !activeExamTimer) return;

    const updateRemainingTime = () => {
      const nextSeconds = Math.max(0, Math.ceil((activeExamTimer.endsAt - Date.now()) / 1000));
      setExamSecondsRemaining(nextSeconds);
      if (nextSeconds === 0) {
        endQuiz("Timed exam submitted automatically when time expired.");
      }
    };

    updateRemainingTime();
    const timerId = window.setInterval(updateRemainingTime, 1000);
    return () => window.clearInterval(timerId);
  }, [activeQuiz, activeExamTimer, answers, quizMode]);

  const answerQuestion = (questionId: string, answer: string) => {
    const wasAnswered = Boolean(answers[questionId]);
    const sessionQuestion = activeQuiz?.find((question) => question.id === questionId);
    const correctAnswer = sessionQuestion?.correctAnswer;
    setAnswers((current) => ({ ...current, [questionId]: answer }));
    if (wasAnswered) return;

    updateQuestionsAndBanks((current) =>
      current.map((question) =>
        question.id === questionId
          ? {
              ...question,
              timesSeen: question.timesSeen + 1,
              timesWrong: question.timesWrong + (answer === (correctAnswer ?? question.correctAnswer) ? 0 : 1),
              dueToday: answer !== (correctAnswer ?? question.correctAnswer),
              guessed: guesses[questionId] ?? question.guessed,
              lastReviewedAt: new Date().toISOString(),
            }
          : question,
      ),
    );
  };

  const toggleGuess = (questionId: string) => {
    const nextValue = !guesses[questionId];
    setGuesses((current) => ({ ...current, [questionId]: nextValue }));
    updateQuestionsAndBanks((current) =>
      current.map((question) => (question.id === questionId ? { ...question, guessed: nextValue } : question)),
    );
  };

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || isEditableShortcutTarget(event.target)) return;
      const key = event.key.toLowerCase();

      if (activePage === "Practice" && activeQuiz) {
        const question = activeQuiz[quizIndex];
        if (!question) return;

        if (/^[a-e]$/.test(key)) {
          const optionIndex = key.charCodeAt(0) - 97;
          if (optionIndex < question.options.length) {
            event.preventDefault();
            answerQuestion(question.id, key.toUpperCase());
          }
          return;
        }

        if (key === "f") {
          event.preventDefault();
          setFlags((current) => ({ ...current, [question.id]: !current[question.id] }));
          return;
        }

        if (key === "g") {
          event.preventDefault();
          toggleGuess(question.id);
          return;
        }

        if (key === "enter") {
          event.preventDefault();
          if (quizIndex >= activeQuiz.length - 1) {
            endQuiz();
          } else {
            setQuizIndex((index) => Math.min(index + 1, activeQuiz.length - 1));
          }
        }
      }

      if (activePage === "Flashcards" && questionList.length) {
        if (key === " ") {
          event.preventDefault();
          setFlashcardRevealed((value) => !value);
        }
        if (key === "enter" || key === "arrowright") {
          event.preventDefault();
          setFlashcardIndex((index) => (index + 1) % questionList.length);
          setFlashcardRevealed(false);
        }
        if (key === "arrowleft") {
          event.preventDefault();
          setFlashcardIndex((index) => (index - 1 + questionList.length) % questionList.length);
          setFlashcardRevealed(false);
        }
      }
    };

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [activePage, activeQuiz, answerQuestion, endQuiz, questionList.length, quizIndex, toggleGuess]);

  const markFlashcardOutcome = (questionId: string, outcome: "known" | "guessed" | "missed" | "favorite") => {
    updateQuestionsAndBanks((current) =>
      current.map((question) => {
        if (question.id !== questionId) return question;
        if (outcome === "favorite") return { ...question, favorite: !question.favorite };

        const missed = outcome === "missed";
        return {
          ...question,
          timesSeen: question.timesSeen + 1,
          timesWrong: question.timesWrong + (missed ? 1 : 0),
          dueToday: missed,
          guessed: outcome === "guessed" ? true : question.guessed,
          lastReviewedAt: new Date().toISOString(),
        };
      }),
    );
  };

  const saveEditorQuestion = () => {
    const bank = selectedBank === "all" ? bankList[0] : bankList.find((item) => item.id === selectedBank);
    const options = [editorDraft.optionA, editorDraft.optionB, editorDraft.optionC, editorDraft.optionD]
      .map((option) => option.trim())
      .filter(Boolean);
    const issues = validateEditorDraft(editorDraft, Boolean(bank));
    if (issues.length || !bank) return issues[0] ?? "Choose a bank before saving.";

    const newQuestion: StudyQuestion = {
      id: makeUniqueId(editorDraft.question, questionList.map((question) => question.id)),
      bankId: bank.id,
      question: editorDraft.question.trim(),
      options,
      correctAnswer: editorDraft.correctAnswer,
      explanation: editorDraft.explanation.trim(),
      topic: editorDraft.topic.trim() || "Unsorted",
      difficulty: editorDraft.difficulty,
      tags: editorDraft.tags.split(",").map((tag) => tag.trim()).filter(Boolean),
      source: "Editor",
      timesWrong: 0,
      timesSeen: 0,
      dueToday: false,
      guessed: false,
      averageTime: 0,
    };

    setQuestionList((current) => [...current, newQuestion]);
    setBankList((current) =>
      current.map((item) =>
        item.id === bank.id
          ? { ...item, questions: item.questions + 1, newQuestions: item.newQuestions + 1, source: "Editor" }
          : item,
      ),
    );
    setVersionHistory((current) => [
      {
        version: `v${current.length + 1}`,
        change: `Saved "${newQuestion.question.slice(0, 64)}${newQuestion.question.length > 64 ? "..." : ""}"`,
        author: "Local editor",
        date: formatShortDate(new Date()),
      },
      ...current,
    ].slice(0, 12));
    setEditorDraft(defaultEditorDraft());
    setSelectedBank(bank.id);
    setSelectedProjectId(bank.projectId);
    return `Saved question to ${bank.name}.`;
  };

  const updateQuestionNote = (questionId: string, note: string) => {
    updateQuestionsAndBanks((current) =>
      current.map((question) => (question.id === questionId ? { ...question, note } : question)),
    );
  };

  const prepareExport = (message: string) => setExportMessage(message);

  const downloadExportFormat = (formatName: string) => {
    const currentQuestions = filteredQuestions.length ? filteredQuestions : questionList;

    if (!currentQuestions.length && formatName !== "Question bank JSON") {
      setExportMessage("No questions match the current filters for export.");
      return;
    }

    if (formatName === "Mistakes CSV") {
      const mistakeQuestions = currentQuestions.filter((question) => question.timesWrong > 0);
      if (!mistakeQuestions.length) {
        setExportMessage("No mistakes match the current filters.");
        return;
      }

      downloadTextFile("dros-mistakes.csv", buildMistakesCsv(mistakeQuestions), "text/csv");
      setExportMessage(`${mistakeQuestions.length} mistake${mistakeQuestions.length === 1 ? "" : "s"} downloaded as CSV.`);
      return;
    }

    if (formatName === "Printable quiz") {
      const selected = currentQuestions.slice(0, Math.min(questionCount, currentQuestions.length));
      downloadTextFile("dros-printable-quiz.txt", buildPrintableQuiz(selected), "text/plain");
      setExportMessage(`${selected.length} question printable quiz downloaded.`);
      return;
    }

    if (formatName === "Moodle GIFT") {
      downloadTextFile("dros-question-bank.gift", buildGiftExport(currentQuestions), "text/plain");
      setExportMessage(`${currentQuestions.length} question${currentQuestions.length === 1 ? "" : "s"} downloaded in Moodle GIFT format.`);
      return;
    }

    if (formatName === "Question bank JSON") {
      const backup = buildQuestionBankBackup({
        banks: bankList,
        courseProjects: courseProjectList,
        questions: questionList,
        sessionHistory,
        versionHistory,
      });
      downloadTextFile("dros-question-bank-backup.json", backup, "application/json");
      setExportMessage(`Full local backup downloaded with ${questionList.length} question${questionList.length === 1 ? "" : "s"}.`);
      return;
    }

    setExportMessage(`${formatName} is not available for download yet.`);
  };

  const inviteShareGroup = () => {
    setShareTargets((current) => [
      ...current,
      {
        group: `Study group ${current.length + 1}`,
        access: "Can review",
        decks: bankList.length,
      },
    ]);
  };

  const dismissDuplicate = (candidateId: string) => {
    setDismissedDuplicates((current) => (current.includes(candidateId) ? current : [...current, candidateId]));
  };

  const mergeDuplicate = (candidate: DuplicateCandidate) => {
    updateQuestionsAndBanks((current) => current.filter((question) => question.id !== candidate.rightId));
    dismissDuplicate(candidate.id);
    setExportMessage("Merged duplicate candidate and updated bank counts.");
  };

  // SECTION: Tools actions
  // Powers exam generation, bulk cleanup, duplicate handling, and export status messages.
  const buildExamBlueprint = () => {
    const pool = getQuizCandidates("Timed Exam");
    const selected = (examConfig.randomizeQuestions ? shuffleItems(pool) : pool).slice(0, Math.min(examConfig.questions, pool.length));
    if (!selected.length) {
      setExportMessage("No questions match the current filters for an exam blueprint.");
      return;
    }
    setQuizMode("Timed Exam");
    setActiveQuiz(prepareSessionQuestions(selected, examConfig.randomizeOptions, preserveAllAbove));
    setQuizIndex(0);
    startExamTimer(examConfig.timeLimit);
    setAnswers({});
    setFlags({});
    setGuesses({});
    setExportMessage(`${selected.length}-question timed exam prepared for ${examConfig.timeLimit} minutes.`);
    setActivePage("Practice");
  };

  const runBulkOperation = (operation: string) => {
    if (operation === "tag") {
      updateQuestionsAndBanks((current) => current.map((question) => ({ ...question, topic: question.topic || "Unsorted" })));
      setExportMessage("Bulk topic cleanup applied to questions without topics.");
    }
    if (operation === "difficulty") {
      updateQuestionsAndBanks((current) =>
        current.map((question) => (question.timesWrong > 0 ? { ...question, difficulty: "Hard" } : question)),
      );
      setExportMessage("Questions with recorded misses were moved to Hard.");
    }
    if (operation === "archive") {
      updateQuestionsAndBanks((current) =>
        current.map((question) =>
          question.timesSeen >= 3 && question.timesWrong === 0 ? { ...question, dueToday: false } : question,
        ),
      );
      setExportMessage("Mastered questions were removed from today's review queue.");
    }
    if (operation === "rollback") {
      updateQuestionsAndBanks((current) => current.filter((question) => question.source !== "CSV" && question.source !== "JSON" && question.source !== "TXT" && question.source !== "GIFT"));
      setExportMessage("Imported questions were rolled back; editor-created questions were kept.");
    }
    if (operation === "printable") {
      setExportMessage(`Printable exam generated from ${Math.min(examConfig.questions, questionList.length)} available questions.`);
    }
    if (operation === "duplicates") {
      setDismissedDuplicates(duplicateCandidateList.map((candidate) => candidate.id));
      setExportMessage("Duplicate queue cleared.");
    }
  };

  // SECTION: Page routing
  // Renders one top-level page at a time while sharing root state through props.
  return (
    <div className={darkMode ? "app-shell theme-dark" : "app-shell"}>
      <Sidebar activePage={activePage} stats={appStats} onNavigate={setActivePage} />
      <main className="workspace">
        <TopBar
          activePage={activePage}
          searchTerm={searchTerm}
          onQuickPractice={() => startQuiz()}
          onSearchChange={setSearchTerm}
          onTemplates={() => setActivePage("Import")}
        />
        {activePage === "Dashboard" && (
          <Dashboard
            stats={appStats}
            importSummary={importSummary}
            banks={visibleBanks}
            courseProjects={courseProjectList}
            questions={questionList}
            weakTopics={weakTopicList}
            sessionHistory={sessionHistory}
            topics={topicOptions}
            selectedProjectId={selectedProjectId}
            selectedBank={selectedBank}
            selectedTopic={selectedTopic}
            selectedDifficulty={selectedDifficulty}
            questionCount={questionCount}
            quizMode={quizMode}
            includeIncorrect={includeIncorrect}
            includeUnseen={includeUnseen}
            includeDue={includeDue}
            onBankChange={setSelectedBank}
            onTopicChange={setSelectedTopic}
            onDifficultyChange={setSelectedDifficulty}
            onQuestionCountChange={setQuestionCount}
            onQuizModeChange={setQuizMode}
            onIncludeIncorrectChange={setIncludeIncorrect}
            onIncludeUnseenChange={setIncludeUnseen}
            onIncludeDueChange={setIncludeDue}
            onProjectChange={changeSelectedProject}
            onCreateBank={openBankCreator}
            onStartQuiz={() => startQuiz()}
            onNavigate={setActivePage}
          />
        )}
        {activePage === "Import" && (
          <ImportPage
            banks={bankList}
            rows={importRows}
            selectedBank={selectedBank}
            setRows={setImportRows}
            summary={importSummary}
            onBankChange={setSelectedBank}
            onCommitToBank={addImportedQuestionsToBank}
            onCreateBank={openBankCreator}
          />
        )}
        {activePage === "Banks" && (
          <BanksPage
            activeSmartFilter={activeSmartFilter}
            banks={bankList}
            createBankOpen={bankCreatorOpen}
            courseProjects={courseProjectList}
            folders={folderList}
            selectedProjectId={selectedProjectId}
            smartFilters={smartFilterList}
            onCreateBank={createBank}
            onCreateBankOpenChange={setBankCreatorOpen}
            onCreateProject={createProject}
            onBankAction={prepareExport}
            onProjectChange={changeSelectedProject}
            onSmartFilterChange={setActiveSmartFilter}
          />
        )}
        {activePage === "Practice" && (
          <PracticePage
            activeQuiz={activeQuiz}
            activeExamTimer={activeExamTimer}
            examSecondsRemaining={examSecondsRemaining}
            hideTimedExamFeedback={quizMode === "Timed Exam" && examConfig.hideExplanations}
            quizIndex={quizIndex}
            answers={answers}
            flags={flags}
            guesses={guesses}
            onAnswer={answerQuestion}
            onToggleFlag={(questionId) => setFlags((current) => ({ ...current, [questionId]: !current[questionId] }))}
            onToggleGuess={toggleGuess}
            onNext={() => setQuizIndex((index) => Math.min(index + 1, (activeQuiz?.length ?? 1) - 1))}
            onPrevious={() => setQuizIndex((index) => Math.max(index - 1, 0))}
            onStartQuiz={() => startQuiz()}
            onEndQuiz={endQuiz}
          />
        )}
        {activePage === "Review" && (
          <ReviewPage
            banks={visibleBanks}
            courseProjects={courseProjectList}
            dueCount={appStats.dueToday}
            questions={questionList}
            onCreateBank={openBankCreator}
            onStartDueReview={() => startQuiz("Due Review")}
          />
        )}
        {activePage === "Analytics" && <AnalyticsPage stats={appStats} weakTopics={weakTopicList} sessionHistory={sessionHistory} />}
        {activePage === "Notebook" && (
          <NotebookPage questions={questionList} onExportMistakes={() => prepareExport(`${appStats.repeatedMistakes} mistakes prepared for export.`)} onNoteChange={updateQuestionNote} />
        )}
        {activePage === "Calendar" && (
          <CalendarPage
            days={calendarDayList}
            dueCount={appStats.dueToday}
            studiedCount={appStats.questionsStudied}
            onStartDueReview={() => startQuiz("Due Review")}
          />
        )}
        {activePage === "Flashcards" && (
          <FlashcardsPage
            flashcardIndex={flashcardIndex}
            revealed={flashcardRevealed}
            onReveal={() => setFlashcardRevealed((value) => !value)}
            onNext={() => {
              if (!questionList.length) return;
              setFlashcardIndex((index) => (index + 1) % questionList.length);
              setFlashcardRevealed(false);
            }}
            onPrevious={() => {
              if (!questionList.length) return;
              setFlashcardIndex((index) => (index - 1 + questionList.length) % questionList.length);
              setFlashcardRevealed(false);
            }}
            questions={questionList}
            onMarkOutcome={markFlashcardOutcome}
          />
        )}
        {activePage === "Editor" && (
          <EditorPage
            banks={bankList}
            draft={editorDraft}
            selectedBank={selectedBank}
            setDraft={setEditorDraft}
            versionHistory={versionHistory}
            onBankChange={setSelectedBank}
            onSave={saveEditorQuestion}
          />
        )}
        {activePage === "Tools" && (
          <ToolsPage
            duplicateCandidates={duplicateCandidateList}
            examConfig={examConfig}
            exportMessage={exportMessage}
            questionCount={questionList.length}
            shareTargets={shareTargets}
            onBulkOperation={runBulkOperation}
            onBuildExam={buildExamBlueprint}
            onDismissDuplicate={dismissDuplicate}
            onExamConfigChange={setExamConfig}
            onInviteGroup={inviteShareGroup}
            onMergeDuplicate={mergeDuplicate}
            onExportFormat={downloadExportFormat}
          />
        )}
        {activePage === "Settings" && (
          <SettingsPage
            dailyReminder={dailyReminder}
            darkMode={darkMode}
            offlineEnabled={offlineEnabled}
            randomizeOptions={randomizeOptions}
            preserveAllAbove={preserveAllAbove}
            tutorMode={tutorMode}
            onDarkModeChange={setDarkMode}
            onDailyReminderChange={setDailyReminder}
            onOfflineChange={setOfflineEnabled}
            onRandomizeOptionsChange={setRandomizeOptions}
            onPreserveAllAboveChange={setPreserveAllAbove}
            onTutorModeChange={setTutorMode}
          />
        )}
      </main>
    </div>
  );
}

// SECTION: Layout components
// Sidebar and top bar provide persistent navigation, search, and quick actions.
function Sidebar({ activePage, stats, onNavigate }: { activePage: Page; stats: AppStats; onNavigate: (page: Page) => void }) {
  const target = Math.max(10, stats.dueToday || stats.questionsStudied || 10);
  const progress = Math.min(100, (stats.questionsStudied / target) * 100);

  return (
    <aside className="sidebar">
      <div className="brand">
        <span className="brand-mark">S</span>
        <div>
          <strong>Dros</strong>
          <span>No-AI MCQ trainer</span>
        </div>
      </div>
      <nav className="nav-list" aria-label="Primary">
        {navItems.map((item) => (
          <button key={item} className={activePage === item ? "nav-item active" : "nav-item"} onClick={() => onNavigate(item)}>
            <Icon name={item} />
            {item}
          </button>
        ))}
      </nav>
      <div className="sidebar-meter">
        <span>Daily target</span>
        <strong>{stats.questionsStudied} / {target}</strong>
        <div className="meter-track">
          <div className="meter-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>
    </aside>
  );
}

function TopBar({
  activePage,
  searchTerm,
  onQuickPractice,
  onSearchChange,
  onTemplates,
}: {
  activePage: Page;
  searchTerm: string;
  onQuickPractice: () => void;
  onSearchChange: (value: string) => void;
  onTemplates: () => void;
}) {
  return (
    <header className="topbar">
      <div>
        <p className="section-label">{activePage}</p>
        <h1>{activePage === "Dashboard" ? "Today's study command center" : pageTitle(activePage)}</h1>
      </div>
      <div className="topbar-actions">
        <div className="search-box">
          <Icon name="Search" />
          <input
            aria-label="Search questions"
            placeholder="Search question text, topic, tag"
            value={searchTerm}
            onChange={(event) => onSearchChange(event.target.value)}
          />
        </div>
        <button className="button secondary" onClick={onTemplates}>Templates</button>
        <button className="button primary" onClick={onQuickPractice}>
          Start practice
        </button>
      </div>
    </header>
  );
}

// SECTION: Dashboard components
// Dashboard panels summarize study progress, import health, weak topics, and recent scores.
function Dashboard(props: {
  stats: AppStats;
  importSummary: ReturnType<typeof summarizeImport>;
  banks: QuestionBank[];
  courseProjects: CourseProject[];
  questions: StudyQuestion[];
  weakTopics: WeakTopicView[];
  sessionHistory: SessionSummary[];
  topics: string[];
  selectedProjectId: string;
  selectedBank: string;
  selectedTopic: string;
  selectedDifficulty: Difficulty | "Any";
  questionCount: number;
  quizMode: QuizMode;
  includeIncorrect: boolean;
  includeUnseen: boolean;
  includeDue: boolean;
  onBankChange: (bank: string) => void;
  onTopicChange: (topic: string) => void;
  onDifficultyChange: (difficulty: Difficulty | "Any") => void;
  onQuestionCountChange: (count: number) => void;
  onQuizModeChange: (mode: QuizMode) => void;
  onIncludeIncorrectChange: (value: boolean) => void;
  onIncludeUnseenChange: (value: boolean) => void;
  onIncludeDueChange: (value: boolean) => void;
  onProjectChange: (projectId: string) => void;
  onCreateBank: () => void;
  onStartQuiz: () => void;
  onNavigate: (page: Page) => void;
}) {
  return (
    <div className="dashboard-grid">
      <section className="hero-panel">
        <div>
          <p className="section-label">Recommended next action</p>
          <h2>
            <span>Create a course project</span>
            <span>then add your first bank.</span>
          </h2>
          <p>
            Start with a separate project for each course, then import or write questions into the matching bank.
          </p>
        </div>
        <div className="hero-actions">
          <button className="button primary" onClick={props.onStartQuiz}>
            Start session
          </button>
          <button className="button ghost" onClick={() => props.onNavigate("Review")}>
            Open review queue
          </button>
        </div>
      </section>

      <QuizBuilder
        banks={props.banks}
        courseProjects={props.courseProjects}
        topics={props.topics}
        selectedProjectId={props.selectedProjectId}
        selectedBank={props.selectedBank}
        selectedTopic={props.selectedTopic}
        selectedDifficulty={props.selectedDifficulty}
        questionCount={props.questionCount}
        quizMode={props.quizMode}
        includeIncorrect={props.includeIncorrect}
        includeUnseen={props.includeUnseen}
        includeDue={props.includeDue}
        onBankChange={props.onBankChange}
        onTopicChange={props.onTopicChange}
        onDifficultyChange={props.onDifficultyChange}
        onQuestionCountChange={props.onQuestionCountChange}
        onQuizModeChange={props.onQuizModeChange}
        onIncludeIncorrectChange={props.onIncludeIncorrectChange}
        onIncludeUnseenChange={props.onIncludeUnseenChange}
        onIncludeDueChange={props.onIncludeDueChange}
        onProjectChange={props.onProjectChange}
        onStartQuiz={props.onStartQuiz}
      />

      <DueReview questions={props.questions} />
      <MetricRow stats={props.stats} />
      <ImportHealth summary={props.importSummary} onOpen={() => props.onNavigate("Import")} />
      <WeakTopics topics={props.weakTopics} />
      <RecentScores sessions={props.sessionHistory} />
      <BankTable banks={props.banks} compact courseProjects={props.courseProjects} onCreateBank={props.onCreateBank} />
    </div>
  );
}

function MetricRow({ stats }: { stats: AppStats }) {
  const metrics = [
    { label: "Questions studied", value: String(stats.questionsStudied), detail: stats.questionsStudied ? "Answered across sessions" : "No sessions yet", tone: "teal" },
    { label: "Current accuracy", value: `${stats.currentAccuracy}%`, detail: stats.questionsStudied ? "Based on answered questions" : "No answers yet", tone: "green" },
    { label: "Due today", value: String(stats.dueToday), detail: stats.dueToday ? "Ready for review" : "No scheduled reviews", tone: "amber" },
    { label: "Repeated mistakes", value: String(stats.repeatedMistakes), detail: stats.repeatedMistakes ? "Missed more than once" : "No misses recorded", tone: "red" },
  ];

  return (
    <section className="metric-row">
      {metrics.map((metric) => (
        <article className={`metric-card ${metric.tone}`} key={metric.label}>
          <span>{metric.label}</span>
          <strong>{metric.value}</strong>
          <small>{metric.detail}</small>
        </article>
      ))}
    </section>
  );
}

function QuizBuilder(props: {
  banks: QuestionBank[];
  courseProjects: CourseProject[];
  topics: string[];
  selectedProjectId: string;
  selectedBank: string;
  selectedTopic: string;
  selectedDifficulty: Difficulty | "Any";
  questionCount: number;
  quizMode: QuizMode;
  includeIncorrect: boolean;
  includeUnseen: boolean;
  includeDue: boolean;
  onBankChange: (bank: string) => void;
  onTopicChange: (topic: string) => void;
  onDifficultyChange: (difficulty: Difficulty | "Any") => void;
  onQuestionCountChange: (count: number) => void;
  onQuizModeChange: (mode: QuizMode) => void;
  onIncludeIncorrectChange: (value: boolean) => void;
  onIncludeUnseenChange: (value: boolean) => void;
  onIncludeDueChange: (value: boolean) => void;
  onProjectChange: (projectId: string) => void;
  onStartQuiz: () => void;
}) {
  return (
    <section className="panel quiz-builder">
      <div className="panel-heading">
        <div>
          <p className="section-label">Study setup</p>
          <h2>Build a deterministic session</h2>
        </div>
        <span className="chip strong">Priority score on</span>
      </div>
      <div className="segmented" role="group" aria-label="Quiz mode">
        {(["Practice", "Timed Exam", "Weakness", "Due Review"] as QuizMode[]).map((mode) => (
          <button
            key={mode}
            aria-pressed={props.quizMode === mode}
            className={props.quizMode === mode ? "selected" : ""}
            onClick={() => props.onQuizModeChange(mode)}
          >
            {mode}
          </button>
        ))}
      </div>
      <div className="form-grid">
        <label>
          Course project
          <select value={props.selectedProjectId} onChange={(event) => props.onProjectChange(event.target.value)}>
            <option value="all">All course projects</option>
            {props.courseProjects.map((project) => (
              <option value={project.id} key={project.id}>
                {project.courseCode} - {project.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Deck
          <select value={props.selectedBank} onChange={(event) => props.onBankChange(event.target.value)}>
            <option value="all">All banks</option>
            {props.banks.map((bank) => (
              <option value={bank.id} key={bank.id}>
                {bank.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Topic
          <select value={props.selectedTopic} onChange={(event) => props.onTopicChange(event.target.value)}>
            {props.topics.map((topic) => (
              <option value={topic} key={topic}>
                {topic}
              </option>
            ))}
          </select>
        </label>
        <label>
          Difficulty
          <select value={props.selectedDifficulty} onChange={(event) => props.onDifficultyChange(event.target.value as Difficulty | "Any")}>
            {difficulties.map((difficulty) => (
              <option value={difficulty} key={difficulty}>
                {difficulty}
              </option>
            ))}
          </select>
        </label>
        <label>
          Count
          <input
            inputMode="numeric"
            min={1}
            type="number"
            value={props.questionCount}
            onChange={(event) => props.onQuestionCountChange(normalizeQuestionCount(event.target.value))}
          />
        </label>
      </div>
      <div className="toggle-row">
        <Toggle label="Incorrect" checked={props.includeIncorrect} onChange={props.onIncludeIncorrectChange} />
        <Toggle label="Unseen" checked={props.includeUnseen} onChange={props.onIncludeUnseenChange} />
        <Toggle label="Due today" checked={props.includeDue} onChange={props.onIncludeDueChange} />
      </div>
      <button className="button primary full-width" onClick={props.onStartQuiz}>
        Generate session
      </button>
    </section>
  );
}

function ImportHealth({ summary, onOpen }: { summary: ReturnType<typeof summarizeImport>; onOpen: () => void }) {
  return (
    <section className="panel import-health">
      <div className="panel-heading">
        <div>
          <p className="section-label">Import health</p>
          <h2>Latest upload preview</h2>
        </div>
        <button className="icon-button" onClick={onOpen} aria-label="Open import page">
          <Icon name="Import" />
        </button>
      </div>
      <div className="import-counts">
        <StatusPill status="valid" count={summary.valid} />
        <StatusPill status="warning" count={summary.warning} />
        <StatusPill status="error" count={summary.error} />
      </div>
      <div className="issue-list">
        <span>Top warnings</span>
        <p>Duplicate option text, missing explanations, inconsistent topic casing.</p>
      </div>
    </section>
  );
}

function WeakTopics({ topics }: { topics: WeakTopicView[] }) {
  return (
    <section className="panel weak-topics">
      <div className="panel-heading">
        <div>
          <p className="section-label">Weakness mode</p>
          <h2>Lowest scoring topics</h2>
        </div>
      </div>
      <div className="topic-list">
        {topics.length === 0 && <p className="rule-note">Weak topics will appear after you answer questions.</p>}
        {topics.slice(0, 4).map((topic) => (
          <div className="topic-row" key={topic.topic}>
            <div>
              <strong>{topic.topic}</strong>
              <span>{topic.missed} missed · {topic.averageTime}s avg</span>
            </div>
            <div className="bar" aria-label={`${topic.topic} accuracy ${topic.accuracy}%`}>
              <span style={{ width: `${topic.accuracy}%` }} />
            </div>
            <em className={topic.status.toLowerCase()}>{topic.accuracy}%</em>
          </div>
        ))}
      </div>
    </section>
  );
}

function DueReview({ questions }: { questions: StudyQuestion[] }) {
  const counts = questions.reduce(
    (boxes, question) => {
      const index = question.dueToday || question.timesWrong > 0 ? 0 : Math.min(4, Math.max(0, question.timesSeen));
      boxes[index] += 1;
      return boxes;
    },
    [0, 0, 0, 0, 0],
  );
  return (
    <section className="panel due-review">
      <div className="panel-heading">
        <div>
          <p className="section-label">Spaced repetition</p>
          <h2>Leitner queue</h2>
        </div>
      </div>
      <div className="leitner-grid">
        {[1, 2, 3, 4, 5].map((box) => {
          return (
            <div className="leitner-box" key={box}>
              <span>Box {box}</span>
              <strong>{counts[box - 1]}</strong>
              <small>{box === 1 ? "Tomorrow" : `${box * 3 + 1} days`}</small>
            </div>
          );
        })}
      </div>
      <p className="rule-note">
        {questions.length ? "Boxes update as questions are answered and reviewed." : "Review boxes will fill after questions are studied."}
      </p>
    </section>
  );
}

function BankTable({
  banks,
  compact = false,
  courseProjects,
  onCreateBank,
}: {
  banks: QuestionBank[];
  compact?: boolean;
  courseProjects: CourseProject[];
  onCreateBank: () => void;
}) {
  const projectNames = useMemo(() => {
    return new Map(courseProjects.map((project) => [project.id, `${project.courseCode} - ${project.name}`]));
  }, [courseProjects]);

  return (
    <section className="panel bank-table">
      <div className="panel-heading">
        <div>
          <p className="section-label">Question banks</p>
          <h2>{compact ? "Active decks" : "All decks"}</h2>
        </div>
        <button className="button secondary" onClick={onCreateBank}>New bank</button>
      </div>
      <div className="table-wrap" role="region" aria-label="Question banks" tabIndex={0}>
        <table className={compact ? "compact-table" : undefined}>
          <thead>
            <tr>
              <th>Name</th>
              <th>Course project</th>
              <th>Questions</th>
              <th>Accuracy</th>
              <th>Due</th>
              <th>Last studied</th>
            </tr>
          </thead>
          <tbody>
            {banks.map((bank) => (
              <tr key={bank.id}>
                <td>
                  <strong>{bank.name}</strong>
                  <span>{bank.description}</span>
                </td>
                <td>{projectNames.get(bank.projectId) ?? "Unassigned"}</td>
                <td>{bank.questions}</td>
                <td>
                  <Accuracy value={bank.accuracy} />
                </td>
                <td>{bank.due}</td>
                <td>{bank.lastStudied}</td>
              </tr>
            ))}
            {banks.length === 0 && (
              <tr>
                <td colSpan={6}>
                  <strong>No banks in this course project yet.</strong>
                  <span>Create a bank to keep this course separate.</span>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function RecentScores({ sessions }: { sessions: SessionSummary[] }) {
  const scores = sessions.slice(0, 8).map((session) => session.score).reverse();
  const latestScore = sessions[0]?.score ?? 0;
  return (
    <section className="panel score-panel">
      <div className="panel-heading">
        <div>
          <p className="section-label">Trend</p>
          <h2>Recent exam scores</h2>
        </div>
        <strong className="score-value">{latestScore}%</strong>
      </div>
      <div className="spark-bars" role="img" aria-label="Recent scores">
        {scores.map((score, index) => (
          <span key={`${score}-${index}`} style={{ height: `${score}%` }} />
        ))}
      </div>
      <p className="rule-note">
        {sessions.length ? `${sessions.length} session${sessions.length === 1 ? "" : "s"} recorded.` : "Exam score history will appear after practice sessions."}
      </p>
    </section>
  );
}

// SECTION: Import workflow
// Handles file/text ingestion, parser feedback, validation preview, and commit-to-bank controls.
function ImportPage({
  banks,
  rows,
  selectedBank,
  setRows,
  summary,
  onBankChange,
  onCommitToBank,
  onCreateBank,
}: {
  banks: QuestionBank[];
  rows: ImportRow[];
  selectedBank: string;
  setRows: (rows: ImportRow[]) => void;
  summary: ReturnType<typeof summarizeImport>;
  onBankChange: (bank: string) => void;
  onCommitToBank: (bankId: string) => number;
  onCreateBank: () => void;
}) {
  const [rawText, setRawText] = useState("");
  const [fileName, setFileName] = useState("");
  const [commitMessage, setCommitMessage] = useState("");
  const [promptCopyMessage, setPromptCopyMessage] = useState("");
  // Tracks import status messages shown inside the upload dropzone.
  const [importFeedback, setImportFeedback] = useState("");
  // Drives the highlighted dropzone state while a file or text is dragged over it.
  const [isDraggingImport, setIsDraggingImport] = useState(false);
  const targetBank = banks.find((bank) => bank.id === selectedBank);
  const importableCount = rows.filter((row) => row.status !== "error").length;

  const parseCurrent = () => {
    setRows(parseImport(fileName, rawText));
    setCommitMessage("");
    setImportFeedback("Import text validated.");
  };

  const onFileChange = (file: File | undefined) => {
    if (!file) return;
    if (!isSupportedImportFile(file.name)) {
      setImportFeedback("Use a CSV, TXT, JSON, or GIFT file.");
      return;
    }

    // File picker and drag-and-drop both use this reader so imports are parsed consistently.
    setFileName(file.name);
    setImportFeedback(`Reading ${file.name}...`);
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "");
      setRawText(content);
      setRows(parseImport(file.name, content));
      setCommitMessage("");
      setImportFeedback(`${file.name} imported and validated.`);
    };
    reader.onerror = () => {
      setImportFeedback(`Could not read ${file.name}.`);
    };
    reader.readAsText(file);
  };

  const onDropImport = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setIsDraggingImport(false);

    // Prefer dropped files when present; fall back to plain text for copied question blocks.
    const file = event.dataTransfer.files?.[0];
    if (file) {
      onFileChange(file);
      return;
    }

    const droppedText = event.dataTransfer.getData("text/plain").trim();
    if (droppedText) {
      const droppedFileName = fileName || "dropped.txt";
      setFileName(droppedFileName);
      setRawText(droppedText);
      setRows(parseImport(droppedFileName, droppedText));
      setCommitMessage("");
      setImportFeedback("Dropped text imported and validated.");
      return;
    }

    setImportFeedback("Drop a supported file or plain text.");
  };

  const onDragOverImport = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
    setIsDraggingImport(true);
  };

  const onDragLeaveImport = (event: DragEvent<HTMLLabelElement>) => {
    // Ignore transitions between children inside the dropzone so the highlight does not flicker.
    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
      setIsDraggingImport(false);
    }
  };

  const commitImport = () => {
    if (!targetBank) {
      setCommitMessage("Choose a bank before adding imported questions.");
      return;
    }

    const added = onCommitToBank(targetBank.id);
    if (!added) {
      setCommitMessage("No importable questions to add.");
      return;
    }

    setRows([]);
    setRawText("");
    setFileName("");
    setImportFeedback("Import committed. Drop another file to add more.");
    setCommitMessage(`${added} questions added to ${targetBank.name}.`);
  };

  const selectAiPromptText = () => {
    const promptText = document.querySelector<HTMLElement>(".ai-prompt-text");
    if (!promptText || !window.getSelection) {
      return false;
    }

    const range = document.createRange();
    range.selectNodeContents(promptText);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    return true;
  };

  const copyAiPrompt = () => {
    const copySelectedPrompt = () => {
      if (!selectAiPromptText()) {
        setPromptCopyMessage("Copy unavailable; select the prompt text.");
        return;
      }

      setPromptCopyMessage(document.execCommand("copy") ? "Prompt copied." : "Prompt selected.");
    };

    if (!navigator.clipboard?.writeText) {
      copySelectedPrompt();
      return;
    }

    navigator.clipboard.writeText(aiPromptTemplate).then(
      () => setPromptCopyMessage("Prompt copied."),
      copySelectedPrompt,
    );
  };

  const selectAiPrompt = () => {
    setPromptCopyMessage(selectAiPromptText() ? "Prompt selected." : "Copy unavailable; select the prompt text.");
  };

  return (
    <div className="page-stack">
      <section className="panel import-workbench">
        <div className="panel-heading">
          <div>
            <p className="section-label">Deterministic parser</p>
            <h2>Upload, clean, validate, then import</h2>
          </div>
          <div className="template-actions">
            <button className="button secondary" onClick={() => { setFileName("template.csv"); setRawText(csvTemplate); setRows([]); setCommitMessage(""); setImportFeedback(""); }}>
              CSV template
            </button>
            <button className="button secondary" onClick={() => { setFileName("template.gift"); setRawText(giftTemplate); setRows([]); setCommitMessage(""); setImportFeedback(""); }}>
              GIFT template
            </button>
          </div>
        </div>
        <div className="ai-prompt-panel" aria-label="AI prompt suggestion">
          <div className="ai-prompt-heading">
            <div>
              <p className="section-label">AI prompt</p>
              <h3>Ask for importer-ready CSV</h3>
            </div>
            <div className="template-actions">
              <button className="button secondary" onClick={selectAiPrompt}>
                Select text
              </button>
              <button className="button secondary" onClick={copyAiPrompt}>
                Copy prompt
              </button>
            </div>
          </div>
          <pre className="ai-prompt-text">{aiPromptTemplate}</pre>
          {promptCopyMessage && <p className="rule-note" aria-live="polite">{promptCopyMessage}</p>}
        </div>
        <div className="import-layout">
          <label
            className={`dropzone${isDraggingImport ? " drag-active" : ""}`}
            onDragEnter={onDragOverImport}
            onDragOver={onDragOverImport}
            onDragLeave={onDragLeaveImport}
            onDrop={onDropImport}
          >
            <Icon name="Upload" />
            <strong>Drop or choose CSV, TXT, JSON, or GIFT</strong>
            <span>Selectable text only. Scanned PDFs stay out of v1.</span>
            <input type="file" accept=".csv,.txt,.json,.gift" onChange={(event) => onFileChange(event.target.files?.[0])} />
            {importFeedback && <span className="dropzone-feedback">{importFeedback}</span>}
          </label>
          <div className="raw-editor">
            <label>
              File name
              <input value={fileName} onChange={(event) => setFileName(event.target.value)} />
            </label>
            <textarea aria-label="Raw import text" value={rawText} onChange={(event) => setRawText(event.target.value)} />
            <button className="button primary" onClick={parseCurrent}>
              Clean & validate
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Import preview</p>
            <h2>{summary.total} parsed questions</h2>
          </div>
          <div className="import-counts inline">
            <StatusPill status="valid" count={summary.valid} />
            <StatusPill status="warning" count={summary.warning} />
            <StatusPill status="error" count={summary.error} />
          </div>
        </div>
        <div className="import-commit">
          {banks.length ? (
            <label>
              Add to bank
              <select value={targetBank?.id ?? ""} onChange={(event) => onBankChange(event.target.value)}>
                <option value="">Choose a bank</option>
                {banks.map((bank) => (
                  <option key={bank.id} value={bank.id}>
                    {bank.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="rule-note">Create a bank before adding imported questions.</p>
          )}
          <button className="button primary" onClick={commitImport} disabled={!targetBank || importableCount === 0}>
            Add {importableCount} questions to bank
          </button>
          <button className="button secondary" onClick={onCreateBank}>
            Create bank
          </button>
        </div>
        {commitMessage && <p className="rule-note">{commitMessage}</p>}
        <ImportPreview rows={rows} />
      </section>
    </div>
  );
}

function ImportPreview({ rows }: { rows: ImportRow[] }) {
  return (
    <div className="table-wrap" role="region" aria-label="Import preview" tabIndex={0}>
      <table>
        <thead>
          <tr>
            <th>Status</th>
            <th>Question</th>
            <th>Options</th>
            <th>Correct</th>
            <th>Topic</th>
            <th>Issues</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              <td>
                <span className={`status-dot ${row.status}`}>{row.status}</span>
              </td>
              <td>
                <strong className="multiline-text">{row.question || "Untitled question"}</strong>
                <span>{row.explanation || "No explanation yet"}</span>
              </td>
              <td>{row.options.length}</td>
              <td>{row.correctAnswer || "-"}</td>
              <td>{row.topic}</td>
              <td>{row.issues.length ? row.issues.join(", ") : "Ready"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// SECTION: Study and review pages
// Practice, review, calendar, flashcards, and notebook pages operate on saved questions.
function PracticePage(props: {
  activeQuiz: StudyQuestion[] | null;
  activeExamTimer: ActiveExamTimer | null;
  examSecondsRemaining: number;
  hideTimedExamFeedback: boolean;
  quizIndex: number;
  answers: Record<string, string>;
  flags: Record<string, boolean>;
  guesses: Record<string, boolean>;
  onAnswer: (questionId: string, answer: string) => void;
  onToggleFlag: (questionId: string) => void;
  onToggleGuess: (questionId: string) => void;
  onNext: () => void;
  onPrevious: () => void;
  onStartQuiz: () => void;
  onEndQuiz: () => void;
}) {
  if (!props.activeQuiz) {
    return (
      <section className="empty-state">
        <Icon name="Practice" />
        <h2>No active session</h2>
        <p>Generate a practice set from the dashboard filters or start with the priority queue.</p>
        <button className="button primary" onClick={props.onStartQuiz}>
          Start priority practice
        </button>
      </section>
    );
  }

  const question = props.activeQuiz[props.quizIndex];
  const selected = props.answers[question.id];
  const isAnswered = Boolean(selected);
  const isCorrect = selected === question.correctAnswer;
  const showAnswerFeedback = isAnswered && !props.hideTimedExamFeedback;
  const progress = ((props.quizIndex + 1) / props.activeQuiz.length) * 100;
  const examProgress = props.activeExamTimer
    ? Math.max(0, Math.min(100, (props.examSecondsRemaining / props.activeExamTimer.totalSeconds) * 100))
    : null;

  return (
    <section className="quiz-screen">
      <div className="quiz-header">
        <div>
          <p className="section-label">Question {props.quizIndex + 1} of {props.activeQuiz.length}</p>
          <h2>{question.topic} · {question.difficulty}</h2>
        </div>
        <div className="quiz-tools">
          <button className={props.flags[question.id] ? "button warning" : "button secondary"} onClick={() => props.onToggleFlag(question.id)}>
            Flag
          </button>
          <button className={props.guesses[question.id] ? "button warning" : "button secondary"} onClick={() => props.onToggleGuess(question.id)}>
            Guessed
          </button>
          <span className={props.examSecondsRemaining <= 60 && props.activeExamTimer ? "timer warning" : "timer"}>
            {props.activeExamTimer ? formatTimer(props.examSecondsRemaining) : "Untimed"}
          </span>
        </div>
      </div>
      <div className="progress-line">
        <span style={{ width: `${progress}%` }} />
      </div>
      {examProgress !== null && (
        <div className="exam-time-line" aria-label="Timed exam remaining time">
          <span style={{ width: `${examProgress}%` }} />
        </div>
      )}
      <article className="question-card">
        <h3 className="multiline-text">{question.question}</h3>
        <div className="option-list">
          {question.options.map((option, index) => {
            const label = String.fromCharCode(65 + index);
            const state =
              showAnswerFeedback && label === question.correctAnswer
                ? "correct"
                : showAnswerFeedback && selected === label
                  ? "wrong"
                  : selected === label
                    ? "selected"
                    : "";
            return (
              <button key={option} className={`answer-option ${state}`} onClick={() => props.onAnswer(question.id, label)}>
                <span>{label}</span>
                {option}
              </button>
            );
          })}
        </div>
        {showAnswerFeedback && (
          <div className={isCorrect ? "feedback correct" : "feedback wrong"}>
            <strong>{isCorrect ? "Correct" : `Incorrect. Correct answer: ${question.correctAnswer}`}</strong>
            <p>{question.explanation}</p>
          </div>
        )}
        {isAnswered && props.hideTimedExamFeedback && (
          <div className="feedback pending">
            <strong>Answer saved</strong>
            <p>Feedback is hidden until the timed exam is submitted.</p>
          </div>
        )}
      </article>
      <div className="quiz-footer">
        <button className="button secondary" onClick={props.onPrevious} disabled={props.quizIndex === 0}>
          Previous
        </button>
        {props.quizIndex === props.activeQuiz.length - 1 ? (
          <button className="button primary" onClick={props.onEndQuiz}>
            Finish review
          </button>
        ) : (
          <button className="button primary" onClick={props.onNext}>
            Next question
          </button>
        )}
      </div>
    </section>
  );
}

function ReviewPage({
  banks,
  courseProjects,
  dueCount,
  questions,
  onCreateBank,
  onStartDueReview,
}: {
  banks: QuestionBank[];
  courseProjects: CourseProject[];
  dueCount: number;
  questions: StudyQuestion[];
  onCreateBank: () => void;
  onStartDueReview: () => void;
}) {
  return (
    <div className="page-stack">
      <section className="panel review-command">
        <div>
          <p className="section-label">Due today</p>
          <h2>{dueCount} question{dueCount === 1 ? "" : "s"} need review</h2>
          <p>{dueCount ? "Start with the due queue before adding new material." : "Scheduled reviews will appear after you study imported questions."}</p>
        </div>
        <button className="button primary" onClick={onStartDueReview}>Start due review</button>
      </section>
      <DueReview questions={questions} />
      <BankTable banks={banks} compact courseProjects={courseProjects} onCreateBank={onCreateBank} />
    </div>
  );
}

// SECTION: Bank management pages
// Project, bank, folder, and smart-filter views organize question collections.
function BanksPage({
  activeSmartFilter,
  banks,
  createBankOpen,
  courseProjects,
  folders,
  selectedProjectId,
  smartFilters,
  onCreateBank,
  onCreateBankOpenChange,
  onCreateProject,
  onBankAction,
  onProjectChange,
  onSmartFilterChange,
}: {
  activeSmartFilter: string;
  banks: QuestionBank[];
  createBankOpen: boolean;
  courseProjects: CourseProject[];
  folders: FolderView[];
  selectedProjectId: string;
  smartFilters: SmartFilterView[];
  onCreateBank: (draft: BankDraft) => void;
  onCreateBankOpenChange: (open: boolean) => void;
  onCreateProject: (draft: ProjectDraft) => string;
  onBankAction: (message: string) => void;
  onProjectChange: (projectId: string) => void;
  onSmartFilterChange: (filter: string) => void;
}) {
  const [bankDraft, setBankDraft] = useState<BankDraft>(() => defaultBankDraft(selectedProjectId, courseProjects));
  const [projectDraft, setProjectDraft] = useState<ProjectDraft>(() => defaultProjectDraft());
  const selectedFilter = smartFilters.find((filter) => filter.name === activeSmartFilter);
  const displayedBanks = selectedProjectId === "all" ? banks : banks.filter((bank) => bank.projectId === selectedProjectId);
  const selectedProject = selectedProjectId === "all" ? undefined : courseProjects.find((project) => project.id === selectedProjectId);
  const totalQuestions = banks.reduce((sum, bank) => sum + bank.questions, 0);
  const dueQuestions = banks.reduce((sum, bank) => sum + bank.due, 0);
  const canCreateBank = Boolean(bankDraft.name.trim() && bankDraft.projectId);
  const canCreateProject = Boolean(projectDraft.name.trim());

  useEffect(() => {
    if (!createBankOpen) return;
    setBankDraft((current) => ({
      ...current,
      projectId: selectedProjectId === "all" ? current.projectId || courseProjects[0]?.id || "" : selectedProjectId,
    }));
  }, [courseProjects, createBankOpen, selectedProjectId]);

  const projectStats = (projectId: string) => {
    const projectBanks = banks.filter((bank) => bank.projectId === projectId);
    return {
      bankCount: projectBanks.length,
      questionCount: projectBanks.reduce((sum, bank) => sum + bank.questions, 0),
      dueCount: projectBanks.reduce((sum, bank) => sum + bank.due, 0),
    };
  };

  const updateBankDraft = <K extends keyof BankDraft>(key: K, value: BankDraft[K]) => {
    setBankDraft((current) => ({ ...current, [key]: value }));
  };

  const updateProjectDraft = <K extends keyof ProjectDraft>(key: K, value: ProjectDraft[K]) => {
    setProjectDraft((current) => ({ ...current, [key]: value }));
  };

  const handleCreateProject = () => {
    const projectId = onCreateProject(projectDraft);
    if (!projectId) return;
    setProjectDraft(defaultProjectDraft());
    setBankDraft((current) => ({ ...current, projectId }));
    onCreateBankOpenChange(true);
  };

  const handleCreateBank = () => {
    if (!canCreateBank) return;
    onCreateBank(bankDraft);
    setBankDraft(defaultBankDraft(bankDraft.projectId, courseProjects));
  };

  return (
    <div className="banks-layout">
      <section className="filter-strip bank-actions">
        <button className="button primary" onClick={() => onCreateBankOpenChange(true)}>Create bank</button>
        <button className="button secondary" onClick={() => onBankAction(`${displayedBanks.length} visible banks queued for duplicate review.`)}>
          Merge selected
        </button>
        <button className="button secondary" onClick={() => onBankAction(`${displayedBanks.filter((bank) => bank.due === 0 && bank.newQuestions === 0).length} inactive banks checked for archive.`)}>
          Archive old decks
        </button>
        <button className="button secondary" onClick={() => onBankAction(`${displayedBanks.length} visible banks prepared as CSV.`)}>
          Export CSV
        </button>
      </section>
      <section className={createBankOpen ? "panel project-panel" : "panel project-panel wide"}>
        <div className="panel-heading">
          <div>
            <p className="section-label">Course projects</p>
            <h2>{selectedProject ? selectedProject.name : "All course projects"}</h2>
          </div>
          <span className="chip strong">{displayedBanks.length} banks</span>
        </div>
        <div className="project-grid">
          <button
            className={selectedProjectId === "all" ? "project-card active" : "project-card"}
            onClick={() => onProjectChange("all")}
          >
            <strong>All courses</strong>
            <span>{banks.length} banks</span>
            <em>{totalQuestions} questions - {dueQuestions} due</em>
          </button>
          {courseProjects.map((project) => {
            const stats = projectStats(project.id);
            return (
              <button
                key={project.id}
                className={selectedProjectId === project.id ? "project-card active" : "project-card"}
                onClick={() => onProjectChange(project.id)}
                style={{ borderTopColor: project.color }}
              >
                <strong>{project.name}</strong>
                <span>{project.courseCode} - {project.term}</span>
                <em>{stats.bankCount} banks - {stats.questionCount} questions - {stats.dueCount} due</em>
              </button>
            );
          })}
        </div>
        <div className="project-create">
          <label>
            Course name
            <input
              placeholder="Course name"
              value={projectDraft.name}
              onChange={(event) => updateProjectDraft("name", event.target.value)}
            />
          </label>
          <label>
            Course code
            <input
              placeholder="Course code"
              value={projectDraft.courseCode}
              onChange={(event) => updateProjectDraft("courseCode", event.target.value)}
            />
          </label>
          <label>
            Term
            <input value={projectDraft.term} onChange={(event) => updateProjectDraft("term", event.target.value)} />
          </label>
          <button className="button secondary" onClick={handleCreateProject} disabled={!canCreateProject}>
            New course project
          </button>
        </div>
      </section>
      {createBankOpen && (
        <section className="panel bank-create-panel">
          <div className="panel-heading">
            <div>
              <p className="section-label">New bank</p>
              <h2>Create an empty question bank</h2>
            </div>
            <button className="button secondary" onClick={() => onCreateBankOpenChange(false)}>Cancel</button>
          </div>
          <div className="form-grid">
            <label>
              Course project
              <select value={bankDraft.projectId} onChange={(event) => updateBankDraft("projectId", event.target.value)}>
                {courseProjects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.courseCode} - {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Bank name
              <input
                autoFocus
                placeholder="Bank name"
                value={bankDraft.name}
                onChange={(event) => updateBankDraft("name", event.target.value)}
              />
            </label>
            <label>
              Source
              <input
                placeholder="Manual entry"
                value={bankDraft.source}
                onChange={(event) => updateBankDraft("source", event.target.value)}
              />
            </label>
            <label>
              Description
              <input
                placeholder="Description"
                value={bankDraft.description}
                onChange={(event) => updateBankDraft("description", event.target.value)}
              />
            </label>
          </div>
          <button className="button primary" onClick={handleCreateBank} disabled={!canCreateBank}>
            Save bank
          </button>
          <p className="rule-note">New banks start empty and stay attached to the selected course project.</p>
        </section>
      )}
      <section className="panel smart-filter-panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Smart filters</p>
            <h2>Find exactly the questions that need action</h2>
          </div>
          <span className="chip strong">{selectedFilter?.matches ?? 0} matches</span>
        </div>
        <div className="smart-filter-grid">
          {smartFilters.length === 0 && <p className="rule-note">Smart filters will appear after question activity exists.</p>}
          {smartFilters.map((filter) => (
            <button
              key={filter.name}
              className={activeSmartFilter === filter.name ? "smart-filter active" : "smart-filter"}
              onClick={() => onSmartFilterChange(filter.name)}
            >
              <strong>{filter.name}</strong>
              <span>{filter.rule}</span>
              <em>{filter.matches}</em>
            </button>
          ))}
        </div>
      </section>
      <section className="panel folder-panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Folders and sharing</p>
            <h2>Organize banks by course, source, or group</h2>
          </div>
        </div>
        <div className="folder-grid">
          {folders.length === 0 && <p className="rule-note">Folders will appear after you create them.</p>}
          {folders.map((folder) => (
            <article className="folder-card" key={folder.name}>
              <strong>{folder.name}</strong>
              <span>{folder.decks} decks · {folder.questions} questions</span>
              <em>{folder.visibility}</em>
            </article>
          ))}
        </div>
      </section>
      <BankTable banks={displayedBanks} courseProjects={courseProjects} onCreateBank={() => onCreateBankOpenChange(true)} />
    </div>
  );
}

function AnalyticsPage({
  stats,
  weakTopics,
  sessionHistory,
}: {
  stats: AppStats;
  weakTopics: WeakTopicView[];
  sessionHistory: SessionSummary[];
}) {
  const insights = deriveInsights(stats, weakTopics, sessionHistory);

  return (
    <div className="dashboard-grid analytics-grid">
      <MetricRow stats={stats} />
      <WeakTopics topics={weakTopics} />
      <RecentScores sessions={sessionHistory} />
      <section className="panel insight-panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Rule-based insights</p>
            <h2>What changed this week</h2>
          </div>
        </div>
        <ul className="insight-list">
          {insights.map((insight) => (
            <li key={insight.title}><strong>{insight.title}</strong> {insight.detail}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}

// SECTION: Supplemental study pages
// Notebook, calendar, and flashcards expose review queues from saved question history.
function NotebookPage({
  questions,
  onExportMistakes,
  onNoteChange,
}: {
  questions: StudyQuestion[];
  onExportMistakes: () => void;
  onNoteChange: (questionId: string, note: string) => void;
}) {
  const missed = questions.filter((question) => question.timesWrong > 0);
  return (
    <section className="panel">
      <div className="panel-heading">
        <div>
          <p className="section-label">Mistake notebook</p>
          <h2>Automatically captured wrong answers</h2>
        </div>
        <button className="button secondary" onClick={onExportMistakes}>Export mistakes</button>
      </div>
      <div className="notebook-list">
        {missed.length === 0 && <p className="rule-note">Wrong answers and notes will appear here after practice.</p>}
        {missed.map((question) => (
          <article className="note-card" key={question.id}>
            <div>
              <strong>{question.topic}</strong>
              <span>{question.timesWrong} misses · last reviewed today</span>
            </div>
            <p className="multiline-text">{question.question}</p>
            <textarea
              value={question.note ?? ""}
              onChange={(event) => onNoteChange(question.id, event.target.value)}
              aria-label={`Personal note for ${question.topic}`}
            />
          </article>
        ))}
      </div>
    </section>
  );
}

function CalendarPage({
  days,
  dueCount,
  studiedCount,
  onStartDueReview,
}: {
  days: CalendarDayView[];
  dueCount: number;
  studiedCount: number;
  onStartDueReview: () => void;
}) {
  const suggestedTarget = Math.max(0, dueCount || Math.ceil(studiedCount / 7));

  return (
    <div className="page-stack">
      <section className="panel calendar-command">
        <div>
          <p className="section-label">Study calendar</p>
          <h2>Plan review load before it piles up</h2>
          <p>{dueCount ? `${dueCount} questions are due for review.` : "Your study calendar will fill after imported questions are scheduled."}</p>
        </div>
        <button className="button primary" onClick={onStartDueReview}>Start today’s queue</button>
      </section>
      <section className="calendar-grid">
        {days.length === 0 && <p className="rule-note">No review days are scheduled yet.</p>}
        {days.map((day) => (
          <article className={day.streak ? "calendar-day active" : "calendar-day"} key={day.date}>
            <div>
              <span>{day.date}</span>
              <strong>{day.due}</strong>
            </div>
            <p>{day.focus}</p>
            <div className="meter-track">
              <div className="meter-fill" style={{ width: `${Math.min(100, (day.completed / Math.max(day.due, 1)) * 100)}%` }} />
            </div>
            <small>{day.completed} completed</small>
          </article>
        ))}
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Exam countdown</p>
            <h2>{days.length ? "Seven-day review load" : "No exam date set"}</h2>
          </div>
          <span className="chip strong">Suggested target: {suggestedTarget}/day</span>
        </div>
        <div className="insight-list">
          <li>
            <strong>{dueCount ? "Review pressure is active." : "No calendar pressure yet."}</strong>{" "}
            {dueCount ? "Finish today's due queue before starting new questions." : "Add questions or answer practice sessions to generate a plan."}
          </li>
        </div>
      </section>
    </div>
  );
}

function FlashcardsPage({
  flashcardIndex,
  questions,
  revealed,
  onMarkOutcome,
  onReveal,
  onNext,
  onPrevious,
}: {
  flashcardIndex: number;
  questions: StudyQuestion[];
  revealed: boolean;
  onMarkOutcome: (questionId: string, outcome: "known" | "guessed" | "missed" | "favorite") => void;
  onReveal: () => void;
  onNext: () => void;
  onPrevious: () => void;
}) {
  const card = questions[flashcardIndex];

  if (!card) {
    return (
      <section className="empty-state">
        <Icon name="Flashcards" />
        <h2>No flashcards yet</h2>
        <p>Import or create questions to review them as flashcards.</p>
      </section>
    );
  }

  return (
    <div className="flashcard-layout">
      <section className={revealed ? "flashcard revealed" : "flashcard"}>
        <div className="panel-heading">
          <div>
            <p className="section-label">Flashcard mode</p>
            <h2>{card.topic} · {card.difficulty}</h2>
          </div>
          <span className="chip strong">{flashcardIndex + 1} / {questions.length}</span>
        </div>
        <div className="flashcard-face">
          <h3 className="multiline-text">{card.question}</h3>
          {revealed ? (
            <div className="flashcard-back">
              <strong>Answer {card.correctAnswer}: {card.options[card.correctAnswer.charCodeAt(0) - 65]}</strong>
              <p>{card.explanation}</p>
              <ul>
                {card.options.map((option, index) => (
                  <li key={option}>{String.fromCharCode(65 + index)}. {option}</li>
                ))}
              </ul>
            </div>
          ) : (
            <p>Question only. Reveal the correct answer, explanation, and options when ready.</p>
          )}
        </div>
        <div className="quiz-footer">
          <button className="button secondary" onClick={onPrevious}>Previous</button>
          <button className="button primary" onClick={onReveal}>{revealed ? "Hide answer" : "Reveal answer"}</button>
          <button className="button secondary" onClick={onNext}>Next</button>
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Confidence capture</p>
            <h2>Mark the review outcome</h2>
          </div>
        </div>
        <div className="confidence-grid">
          <button className="button secondary" onClick={() => onMarkOutcome(card.id, "known")}>I knew this</button>
          <button className="button warning" onClick={() => onMarkOutcome(card.id, "guessed")}>I guessed</button>
          <button className="button secondary" onClick={() => onMarkOutcome(card.id, "missed")}>Didn't know</button>
          <button className="button secondary" onClick={() => onMarkOutcome(card.id, "favorite")}>
            {card.favorite ? "Unfavorite" : "Favorite"}
          </button>
        </div>
      </section>
    </div>
  );
}

// SECTION: Creation and tools pages
// Editor, quality tools, and settings mutate questions or app preferences.
function EditorPage({
  banks,
  draft,
  selectedBank,
  setDraft,
  versionHistory,
  onBankChange,
  onSave,
}: {
  banks: QuestionBank[];
  draft: EditorDraft;
  selectedBank: string;
  setDraft: (draft: EditorDraft | ((current: EditorDraft) => EditorDraft)) => void;
  versionHistory: VersionEntry[];
  onBankChange: (bank: string) => void;
  onSave: () => string;
}) {
  const [saveMessage, setSaveMessage] = useState("");
  const update = <K extends keyof EditorDraft>(key: K, value: EditorDraft[K]) => {
    setDraft((current) => ({ ...current, [key]: value }));
  };
  const validationWarnings = validateEditorDraft(draft, selectedBank !== "all" || banks.length > 0);

  return (
    <div className="editor-layout">
      <section className="panel editor-panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Question editor</p>
            <h2>Edit content with validation beside it</h2>
          </div>
          <button className="button primary" onClick={() => setSaveMessage(onSave())}>Save version</button>
        </div>
        <label>
          Bank
          <select value={selectedBank} onChange={(event) => onBankChange(event.target.value)}>
            <option value="all">First available bank</option>
            {banks.map((bank) => (
              <option key={bank.id} value={bank.id}>{bank.name}</option>
            ))}
          </select>
        </label>
        <label>
          Question body
          <textarea value={draft.question} onChange={(event) => update("question", event.target.value)} />
        </label>
        <div className="form-grid">
          <label>Option A<input value={draft.optionA} onChange={(event) => update("optionA", event.target.value)} /></label>
          <label>Option B<input value={draft.optionB} onChange={(event) => update("optionB", event.target.value)} /></label>
          <label>Option C<input value={draft.optionC} onChange={(event) => update("optionC", event.target.value)} /></label>
          <label>Option D<input value={draft.optionD} onChange={(event) => update("optionD", event.target.value)} /></label>
          <label>
            Correct
            <select value={draft.correctAnswer} onChange={(event) => update("correctAnswer", event.target.value)}>
              {["A", "B", "C", "D"].map((answer) => <option key={answer}>{answer}</option>)}
            </select>
          </label>
          <label>
            Difficulty
            <select value={draft.difficulty} onChange={(event) => update("difficulty", event.target.value as Difficulty)}>
              {["Easy", "Medium", "Hard"].map((difficulty) => <option key={difficulty}>{difficulty}</option>)}
            </select>
          </label>
          <label>Topic<input value={draft.topic} onChange={(event) => update("topic", event.target.value)} /></label>
          <label>Tags<input value={draft.tags} onChange={(event) => update("tags", event.target.value)} /></label>
        </div>
        <label>
          Explanation
          <textarea value={draft.explanation} onChange={(event) => update("explanation", event.target.value)} />
        </label>
        {saveMessage && <p className="rule-note">{saveMessage}</p>}
      </section>
      <section className="panel editor-side">
        <div className="panel-heading">
          <div>
            <p className="section-label">Student preview</p>
            <h2>{draft.topic || "Unsorted"}</h2>
          </div>
        </div>
        <article className="question-preview">
          <h3 className="multiline-text">{draft.question}</h3>
          {[draft.optionA, draft.optionB, draft.optionC, draft.optionD].map((option, index) => (
            <div className={draft.correctAnswer === String.fromCharCode(65 + index) ? "preview-option correct" : "preview-option"} key={`${option}-${index}`}>
              <span>{String.fromCharCode(65 + index)}</span>
              {option}
            </div>
          ))}
        </article>
        <div className="validation-list">
          {validationWarnings.length === 0 && <span>Ready to save</span>}
          {validationWarnings.map((warning) => (
            <span key={warning}>{warning}</span>
          ))}
        </div>
        <div className="version-list">
          {versionHistory.length === 0 && <p className="rule-note">Version history will appear after saves.</p>}
          {versionHistory.map((item) => (
            <article key={item.version}>
              <strong>{item.version}</strong>
              <span>{item.change}</span>
              <small>{item.date} · {item.author}</small>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

function ToolsPage({
  duplicateCandidates,
  examConfig,
  exportMessage,
  questionCount,
  shareTargets,
  onBulkOperation,
  onBuildExam,
  onDismissDuplicate,
  onExamConfigChange,
  onExportFormat,
  onInviteGroup,
  onMergeDuplicate,
}: {
  duplicateCandidates: DuplicateCandidate[];
  examConfig: ExamConfig;
  exportMessage: string;
  questionCount: number;
  shareTargets: ShareTarget[];
  onBulkOperation: (operation: string) => void;
  onBuildExam: () => void;
  onDismissDuplicate: (candidateId: string) => void;
  onExamConfigChange: (config: ExamConfig | ((current: ExamConfig) => ExamConfig)) => void;
  onExportFormat: (formatName: string) => void;
  onInviteGroup: () => void;
  onMergeDuplicate: (candidate: DuplicateCandidate) => void;
}) {
  const updateExamConfig = <K extends keyof ExamConfig>(key: K, value: ExamConfig[K]) => {
    onExamConfigChange((current) => ({ ...current, [key]: value }));
  };

  return (
    <div className="dashboard-grid tools-grid">
      <section className="panel duplicate-panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Duplicate detection</p>
            <h2>Rule-based similarity queue</h2>
          </div>
          <span className="chip strong">{duplicateCandidates.length} candidates</span>
        </div>
        <div className="duplicate-list">
          {duplicateCandidates.length === 0 && <p className="rule-note">Duplicate candidates will appear after imports are compared.</p>}
          {duplicateCandidates.map((candidate) => (
            <article key={candidate.id}>
              <strong>{candidate.match}% match</strong>
              <p>{candidate.left}</p>
              <p>{candidate.right}</p>
              <span>{candidate.reason}</span>
              <div className="tool-actions">
                <button className="button secondary" onClick={() => onDismissDuplicate(candidate.id)}>Keep both</button>
                <button className="button primary" onClick={() => onMergeDuplicate(candidate)}>Merge</button>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Exports</p>
            <h2>Print, backup, and LMS formats</h2>
          </div>
        </div>
        <div className="tool-list">
          {exportFormats.map((format) => (
            <button key={format.name} className="tool-row" onClick={() => onExportFormat(format.name)}>
              <strong>{format.name}</strong>
              <span>{format.detail}</span>
            </button>
          ))}
        </div>
        <p className="rule-note">{exportMessage}</p>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Sharing</p>
            <h2>Deck access and collaboration</h2>
          </div>
          <button className="button secondary" onClick={onInviteGroup}>Invite group</button>
        </div>
        <div className="share-list">
          {shareTargets.length === 0 && <p className="rule-note">Shared groups will appear after you invite collaborators.</p>}
          {shareTargets.map((target) => (
            <article key={target.group}>
              <strong>{target.group}</strong>
              <span>{target.access}</span>
              <em>{target.decks} decks</em>
            </article>
          ))}
        </div>
      </section>
      <section className="panel exam-builder-panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Exam builder</p>
            <h2>Create a realistic simulation</h2>
          </div>
          <span className="chip strong">{examConfig.timeLimit} minutes</span>
        </div>
        <div className="form-grid">
          <label>
            Questions
            <input
              value={examConfig.questions}
              inputMode="numeric"
              type="number"
              onChange={(event) => updateExamConfig("questions", normalizeQuestionCount(event.target.value))}
            />
          </label>
          <label>
            Time limit
            <input
              value={examConfig.timeLimit}
              inputMode="numeric"
              type="number"
              onChange={(event) => updateExamConfig("timeLimit", normalizeQuestionCount(event.target.value))}
            />
          </label>
          <label>
            Topic mix
            <select value={examConfig.topicMix} onChange={(event) => updateExamConfig("topicMix", event.target.value)}>
              <option>Weak weighted</option><option>Even by topic</option><option>Selected uploads only</option>
            </select>
          </label>
          <label>
            Difficulty mix
            <select value={examConfig.difficultyMix} onChange={(event) => updateExamConfig("difficultyMix", event.target.value)}>
              <option>Board style</option><option>Mostly hard</option><option>New questions only</option>
            </select>
          </label>
        </div>
        <div className="toggle-row">
          <Toggle label="Randomize questions" checked={examConfig.randomizeQuestions} onChange={(value) => updateExamConfig("randomizeQuestions", value)} />
          <Toggle label="Randomize options" checked={examConfig.randomizeOptions} onChange={(value) => updateExamConfig("randomizeOptions", value)} />
          <Toggle label="Hide explanations until submit" checked={examConfig.hideExplanations} onChange={(value) => updateExamConfig("hideExplanations", value)} />
        </div>
        <button className="button primary full-width" onClick={onBuildExam}>Build exam blueprint</button>
        <p className="rule-note">{questionCount} questions available.</p>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Bulk operations</p>
            <h2>Manage question quality at scale</h2>
          </div>
        </div>
        <div className="bulk-grid">
          <button className="button secondary" onClick={() => onBulkOperation("tag")}>Bulk tag topics</button>
          <button className="button secondary" onClick={() => onBulkOperation("difficulty")}>Change difficulty</button>
          <button className="button secondary" onClick={() => onBulkOperation("archive")}>Archive mastered</button>
          <button className="button secondary" onClick={() => onBulkOperation("rollback")}>Rollback import</button>
          <button className="button secondary" onClick={() => onBulkOperation("printable")}>Generate printable exam</button>
          <button className="button secondary" onClick={() => onBulkOperation("duplicates")}>Clear duplicate flags</button>
        </div>
      </section>
    </div>
  );
}

function SettingsPage(props: {
  dailyReminder: boolean;
  darkMode: boolean;
  offlineEnabled: boolean;
  randomizeOptions: boolean;
  preserveAllAbove: boolean;
  tutorMode: boolean;
  onDarkModeChange: (value: boolean) => void;
  onDailyReminderChange: (value: boolean) => void;
  onOfflineChange: (value: boolean) => void;
  onRandomizeOptionsChange: (value: boolean) => void;
  onPreserveAllAboveChange: (value: boolean) => void;
  onTutorModeChange: (value: boolean) => void;
}) {
  return (
    <div className="settings-grid">
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Study behavior</p>
            <h2>Quiz and review controls</h2>
          </div>
        </div>
        <div className="settings-list">
          <Toggle label="Tutor mode: show explanation immediately" checked={props.tutorMode} onChange={props.onTutorModeChange} />
          <Toggle label="Randomize answer order" checked={props.randomizeOptions} onChange={props.onRandomizeOptionsChange} />
          <Toggle label="Keep all/none-of-the-above at bottom" checked={props.preserveAllAbove} onChange={props.onPreserveAllAboveChange} />
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">App preferences</p>
            <h2>Offline, theme, and reminders</h2>
          </div>
        </div>
        <div className="settings-list">
          <Toggle label="Download active banks for offline study" checked={props.offlineEnabled} onChange={props.onOfflineChange} />
          <Toggle label="Dark app shell" checked={props.darkMode} onChange={props.onDarkModeChange} />
          <Toggle label="Daily review reminder" checked={props.dailyReminder} onChange={props.onDailyReminderChange} />
        </div>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="section-label">Keyboard shortcuts</p>
            <h2>Fast quiz input</h2>
          </div>
        </div>
        <div className="shortcut-list">
          <span><kbd>A-D</kbd> answer</span>
          <span><kbd>F</kbd> flag</span>
          <span><kbd>G</kbd> guessed</span>
          <span><kbd>Space</kbd> reveal flashcard</span>
          <span><kbd>Enter</kbd> next question</span>
        </div>
      </section>
    </div>
  );
}

// SECTION: Reusable display primitives
// Small shared controls keep toggles, status pills, accuracy bars, and icons consistent.
function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void }) {
  return (
    <label className="toggle">
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      <span />
      {label}
    </label>
  );
}

function StatusPill({ status, count }: { status: "valid" | "warning" | "error"; count: number }) {
  return (
    <div className={`status-pill ${status}`}>
      <strong>{count}</strong>
      <span>{status}</span>
    </div>
  );
}

function Accuracy({ value }: { value: number }) {
  return (
    <div className="accuracy">
      <span>{value}%</span>
      <div className="bar">
        <span style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

// SECTION: Derived data helpers
// These pure helpers transform saved questions and sessions into dashboard-ready models.
function summarizeQuestions(questions: StudyQuestion[], sessions: SessionSummary[]): AppStats {
  const answered = questions.reduce((sum, question) => sum + question.timesSeen, 0);
  const misses = questions.reduce((sum, question) => sum + question.timesWrong, 0);
  const dueToday = questions.filter((question) => question.dueToday).length;

  return {
    questionsStudied: answered,
    currentAccuracy: answered ? Math.max(0, Math.round(((answered - misses) / answered) * 100)) : sessions[0]?.score ?? 0,
    dueToday,
    repeatedMistakes: questions.filter((question) => question.timesWrong > 1).length,
  };
}

function deriveWeakTopics(questions: StudyQuestion[]): WeakTopicView[] {
  const byTopic = new Map<string, { missed: number; seen: number; totalTime: number }>();

  questions.forEach((question) => {
    const current = byTopic.get(question.topic) ?? { missed: 0, seen: 0, totalTime: 0 };
    current.missed += question.timesWrong;
    current.seen += question.timesSeen;
    current.totalTime += question.averageTime;
    byTopic.set(question.topic || "Unsorted", current);
  });

  return Array.from(byTopic.entries())
    .map(([topic, stats]) => {
      const accuracy = stats.seen ? Math.max(0, Math.round(((stats.seen - stats.missed) / stats.seen) * 100)) : 0;
      return {
        topic,
        accuracy,
        missed: stats.missed,
        averageTime: stats.seen ? Math.round(stats.totalTime / stats.seen) : 0,
        status: accuracy < 60 ? "Weak" as const : accuracy < 75 ? "Slow" as const : accuracy < 90 ? "Stable" as const : "Strong" as const,
      };
    })
    .filter((topic) => topic.missed > 0 || topic.accuracy > 0)
    .sort((left, right) => left.accuracy - right.accuracy || right.missed - left.missed);
}

function deriveSmartFilters(questions: StudyQuestion[]): SmartFilterView[] {
  if (!questions.length) return [];

  return [
    { name: "Wrong twice", rule: "times_wrong >= 2", matches: questions.filter((question) => question.timesWrong >= 2).length },
    { name: "Unseen", rule: "times_seen = 0", matches: questions.filter((question) => question.timesSeen === 0).length },
    {
      name: "Hard without explanation",
      rule: "difficulty = Hard and explanation empty",
      matches: questions.filter((question) => question.difficulty === "Hard" && !question.explanation).length,
    },
    { name: "Due today", rule: "review_schedule.due_at <= today", matches: questions.filter((question) => question.dueToday).length },
    { name: "Guessed recently", rule: "was_guessed = true", matches: questions.filter((question) => question.guessed).length },
    { name: "Favorites", rule: "favorite = true", matches: questions.filter((question) => question.favorite).length },
  ];
}

function deriveFolders(projects: CourseProject[], banks: QuestionBank[]): FolderView[] {
  return projects.map((project) => {
    const projectBanks = banks.filter((bank) => bank.projectId === project.id);
    return {
      name: project.name,
      decks: projectBanks.length,
      questions: projectBanks.reduce((sum, bank) => sum + bank.questions, 0),
      visibility: "Private",
    };
  });
}

function deriveCalendarDays(questions: StudyQuestion[]): CalendarDayView[] {
  if (!questions.length) return [];

  const due = questions.filter((question) => question.dueToday).length;
  const today = new Date();
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() + index);
    return {
      date: formatShortDate(date),
      due: index === 0 ? due : 0,
      completed: 0,
      focus: index === 0 && due ? "Due review" : "Open",
      streak: index === 0,
    };
  });
}

function deriveInsights(stats: AppStats, weakTopics: WeakTopicView[], sessions: SessionSummary[]) {
  if (!stats.questionsStudied && !sessions.length) {
    return [{ title: "No insights yet.", detail: "Analytics will populate after you study questions." }];
  }

  const insights = [
    {
      title: "Current accuracy.",
      detail: `${stats.currentAccuracy}% across ${stats.questionsStudied} answered questions.`,
    },
  ];

  if (weakTopics[0]) {
    insights.push({
      title: "Lowest topic.",
      detail: `${weakTopics[0].topic} is at ${weakTopics[0].accuracy}% with ${weakTopics[0].missed} misses.`,
    });
  }

  if (stats.dueToday) {
    insights.push({
      title: "Review queue.",
      detail: `${stats.dueToday} questions are due today.`,
    });
  }

  return insights;
}

function deriveDuplicateCandidates(questions: StudyQuestion[]): DuplicateCandidate[] {
  const candidates: DuplicateCandidate[] = [];

  for (let leftIndex = 0; leftIndex < questions.length; leftIndex += 1) {
    for (let rightIndex = leftIndex + 1; rightIndex < questions.length; rightIndex += 1) {
      const left = questions[leftIndex];
      const right = questions[rightIndex];
      if (normalizeComparableText(left.question) !== normalizeComparableText(right.question)) continue;

      candidates.push({
        id: `${left.id}-${right.id}`,
        leftId: left.id,
        rightId: right.id,
        left: left.question,
        right: right.question,
        match: 100,
        reason: "Same normalized question text",
      });
    }
  }

  return candidates;
}

// SECTION: Data mutation helpers
// Utility functions recalculate aggregates, randomize sessions, and validate editor drafts.
function recalculateBanks(banks: QuestionBank[], questions: StudyQuestion[]) {
  return banks.map((bank) => {
    const bankQuestions = questions.filter((question) => question.bankId === bank.id);
    const seen = bankQuestions.reduce((sum, question) => sum + question.timesSeen, 0);
    const wrong = bankQuestions.reduce((sum, question) => sum + question.timesWrong, 0);

    return {
      ...bank,
      questions: bankQuestions.length,
      accuracy: seen ? Math.max(0, Math.round(((seen - wrong) / seen) * 100)) : 0,
      due: bankQuestions.filter((question) => question.dueToday).length,
      newQuestions: bankQuestions.filter((question) => question.timesSeen === 0).length,
      lastStudied: bankQuestions.some((question) => question.lastReviewedAt) ? "Recently" : bank.lastStudied,
    };
  });
}

function shuffleItems<T>(items: T[]) {
  return [...items].sort(() => Math.random() - 0.5);
}

function prepareSessionQuestions(questions: StudyQuestion[], randomizeAnswerOptions: boolean, preservePinnedAnswers: boolean) {
  if (!randomizeAnswerOptions) return questions;
  return questions.map((question) => shuffleQuestionOptions(question, preservePinnedAnswers));
}

function shuffleQuestionOptions(question: StudyQuestion, preservePinnedAnswers: boolean): StudyQuestion {
  const correctIndex = answerLetterToIndex(question.correctAnswer);
  if (correctIndex < 0 || correctIndex >= question.options.length) return question;

  const indexedOptions = question.options.map((option, index) => ({ option, index }));
  const movableOptions: typeof indexedOptions = [];
  const pinnedOptions: typeof indexedOptions = [];

  indexedOptions.forEach((item) => {
    if (preservePinnedAnswers && isPinnedAnswerOption(item.option)) pinnedOptions.push(item);
    else movableOptions.push(item);
  });

  const shuffledOptions = [...shuffleItems(movableOptions), ...pinnedOptions];
  const nextCorrectIndex = shuffledOptions.findIndex((item) => item.index === correctIndex);
  if (nextCorrectIndex < 0) return question;

  return {
    ...question,
    options: shuffledOptions.map((item) => item.option),
    correctAnswer: String.fromCharCode(65 + nextCorrectIndex),
  };
}

function isPinnedAnswerOption(option: string) {
  const normalized = option.toLowerCase().replace(/[^a-z]+/g, " ").trim();
  return /^(all|none) of (the )?above$/.test(normalized) || normalized === "all of these" || normalized === "none of these";
}

function formatShortDate(date: Date) {
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatTimer(totalSeconds: number) {
  const safeSeconds = Math.max(0, totalSeconds);
  const minutes = Math.floor(safeSeconds / 60);
  const seconds = safeSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function validateEditorDraft(draft: EditorDraft, hasBank: boolean) {
  const issues: string[] = [];
  const options = [draft.optionA, draft.optionB, draft.optionC, draft.optionD].map((option) => option.trim()).filter(Boolean);
  const correctIndex = draft.correctAnswer.charCodeAt(0) - 65;

  if (!hasBank) issues.push("Choose a bank before saving");
  if (!draft.question.trim()) issues.push("Question body is required");
  if (options.length < 2) issues.push("At least two answer options are required");
  if (correctIndex < 0 || correctIndex >= options.length) issues.push("Correct answer must match an option");
  if (!draft.explanation.trim()) issues.push("Explanation is missing");
  if (!draft.topic.trim()) issues.push("Topic is missing");

  return issues;
}

function answerLetterToIndex(answer: string) {
  return answer.toUpperCase().charCodeAt(0) - 65;
}

function buildMistakesCsv(questions: StudyQuestion[]) {
  return buildCsv([
    ["topic", "difficulty", "question", "correct_answer", "correct_option", "explanation", "times_wrong", "note", "tags"],
    ...questions.map((question) => {
      const correctOption = question.options[answerLetterToIndex(question.correctAnswer)] ?? "";
      return [
        question.topic,
        question.difficulty,
        question.question,
        question.correctAnswer,
        correctOption,
        question.explanation,
        String(question.timesWrong),
        question.note ?? "",
        question.tags?.join("; ") ?? "",
      ];
    }),
  ]);
}

function buildPrintableQuiz(questions: StudyQuestion[]) {
  const questionSheet = questions
    .map((question, questionIndex) => {
      const options = question.options
        .map((option, optionIndex) => `   ${String.fromCharCode(65 + optionIndex)}. ${option}`)
        .join("\n");
      return `${questionIndex + 1}. ${question.question}\n${options}`;
    })
    .join("\n\n");
  const answerKey = questions
    .map((question, index) => {
      const correctOption = question.options[answerLetterToIndex(question.correctAnswer)] ?? "";
      return `${index + 1}. ${question.correctAnswer} - ${correctOption}\n   ${question.explanation}`;
    })
    .join("\n\n");

  return `Dros printable quiz\nGenerated ${new Date().toLocaleString()}\n\nQuestions\n\n${questionSheet}\n\nAnswer key\n\n${answerKey}\n`;
}

function buildGiftExport(questions: StudyQuestion[]) {
  return questions
    .map((question, questionIndex) => {
      const title = giftSafeText(question.title || `${question.topic || "Question"} ${questionIndex + 1}`);
      const options = question.options
        .map((option, optionIndex) => {
          const prefix = question.correctAnswer === String.fromCharCode(65 + optionIndex) ? "=" : "~";
          return `${prefix}${giftSafeText(option)}`;
        })
        .join("\n");
      const explanation = question.explanation ? `\n####${giftSafeText(question.explanation)}` : "";
      return `::${title}::${giftSafeText(question.question)} {\n${options}${explanation}\n}`;
    })
    .join("\n\n");
}

function buildQuestionBankBackup(data: {
  banks: QuestionBank[];
  courseProjects: CourseProject[];
  questions: StudyQuestion[];
  sessionHistory: SessionSummary[];
  versionHistory: VersionEntry[];
}) {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: "Dros",
      version: 1,
      ...data,
    },
    null,
    2,
  );
}

function buildCsv(rows: string[][]) {
  return rows.map((row) => row.map(formatCsvValue).join(",")).join("\n");
}

function formatCsvValue(value: string) {
  if (/[",\n\r]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

function giftSafeText(value: string) {
  return value.replace(/[{}]/g, "").trim();
}

function downloadTextFile(fileName: string, content: string, type: string) {
  if (typeof document === "undefined") return;

  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

// SECTION: Default state factories
// Factory functions produce fresh defaults for forms and settings that are persisted later.
function defaultProjectDraft(): ProjectDraft {
  return {
    name: "",
    courseCode: "",
    term: "Current term",
  };
}

function defaultBankDraft(selectedProjectId: string, courseProjects: CourseProject[]): BankDraft {
  return {
    name: "",
    description: "",
    source: "",
    projectId: selectedProjectId === "all" ? courseProjects[0]?.id ?? "" : selectedProjectId,
  };
}

function defaultEditorDraft(): EditorDraft {
  return {
    question: "",
    optionA: "",
    optionB: "",
    optionC: "",
    optionD: "",
    correctAnswer: "A",
    explanation: "",
    topic: "",
    difficulty: "Easy",
    tags: "",
  };
}

function defaultExamConfig(): ExamConfig {
  return {
    questions: 80,
    timeLimit: 90,
    topicMix: "Weak weighted",
    difficultyMix: "Board style",
    randomizeQuestions: true,
    randomizeOptions: true,
    hideExplanations: true,
  };
}

// SECTION: Persistence and normalization helpers
// These helpers protect browser storage, numeric inputs, IDs, and comparable text handling.
function readDatabaseValue<T>(value: unknown, fallback: T): T {
  return value === undefined ? fallback : (value as T);
}

function persistDatabaseValue<T>(databaseLoaded: boolean, key: string, value: T) {
  if (!databaseLoaded) return;
  void saveStoredValue(key, value);
}

function normalizeQuestionCount(value: string) {
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed)) return 1;
  return Math.max(1, Math.min(parsed, 500));
}

function isEditableShortcutTarget(target: EventTarget | null) {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ["INPUT", "SELECT", "TEXTAREA"].includes(target.tagName);
}

function isSupportedImportFile(fileName: string) {
  // Keep the accepted extensions in sync with the import dropzone file input.
  return /\.(csv|txt|json|gift)$/i.test(fileName);
}

function makeUniqueId(value: string, existingIds: string[]) {
  const base = slugify(value) || "item";
  const existing = new Set(existingIds);
  if (!existing.has(base)) return base;

  let suffix = 2;
  while (existing.has(`${base}-${suffix}`)) {
    suffix += 1;
  }
  return `${base}-${suffix}`;
}

function slugify(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeComparableText(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

// SECTION: Inline icons and page labels
// Icon paths and page titles keep navigation assets colocated with the app shell.
function Icon({ name }: { name: string }) {
  const paths: Record<string, string> = {
    Dashboard: "M4 13h7V4H4v9Zm9 7h7V4h-7v16ZM4 20h7v-5H4v5Z",
    Import: "M12 3v10m0-10 4 4m-4-4-4 4M4 15v4h16v-4",
    Banks: "M4 5h16v4H4V5Zm0 6h16v8H4v-8Zm3 3h6",
    Practice: "M7 4h10l3 3v13H4V4h3Zm2 7h6M9 15h4",
    Review: "M5 4h14v16H5V4Zm4 4h6M9 12h6M9 16h3",
    Analytics: "M5 19V5m0 14h15M9 16V9m4 7V6m4 10v-4",
    Notebook: "M6 4h11l2 2v14H6V4Zm3 5h7M9 13h7M9 17h4",
    Calendar: "M7 3v4m10-4v4M4 8h16M5 5h14v15H5V5Zm4 7h2m3 0h2M9 16h2m3 0h2",
    Flashcards: "M5 6h11a3 3 0 0 1 3 3v9H8a3 3 0 0 1-3-3V6Zm3-3h9",
    Editor: "M4 20h4l11-11-4-4L4 16v4Zm10-14 4 4",
    Tools: "M14 7 9 12m0 0 3 3m-3-3H4m10-8h6v6m0 4v6h-6",
    Settings: "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Zm0-5v3m0 12v3M4.2 4.2l2.1 2.1m11.4 11.4 2.1 2.1M3 12h3m12 0h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1",
    Search: "M10.5 18a7.5 7.5 0 1 1 5.3-12.8 7.5 7.5 0 0 1-5.3 12.8Zm5.5-2 4 4",
    Upload: "M12 16V4m0 0-5 5m5-5 5 5M4 18v2h16v-2",
  };

  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="icon">
      <path d={paths[name] ?? paths.Dashboard} />
    </svg>
  );
}

function summarizeImport(rows: ImportRow[]) {
  return {
    total: rows.length,
    valid: rows.filter((row) => row.status === "valid").length,
    warning: rows.filter((row) => row.status === "warning").length,
    error: rows.filter((row) => row.status === "error").length,
  };
}

function pageTitle(page: Page) {
  const titles: Record<Page, string> = {
    Dashboard: "Today's study command center",
    Import: "Import workbench",
    Banks: "Question bank manager",
    Practice: "Practice session",
    Review: "Spaced repetition review",
    Analytics: "Performance analytics",
    Notebook: "Mistake notebook",
    Calendar: "Study calendar",
    Flashcards: "Flashcard review",
    Editor: "Question editor",
    Tools: "Quality and export tools",
    Settings: "Study settings",
  };
  return titles[page];
}

export default App;
