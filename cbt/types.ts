/* ── CBT: shapes ──
   The question bank and the papers built from it. None of this is in
   AppState: it lives in the tables of supabase/cbt.sql, and only a finished
   paper's summary (a MockTest and its ErrorEntries) crosses into the synced
   blob. */

import { Subject } from '../types';

/** `multi`: one or more of four options are right (JEE Advanced). Shared bank only. */
export type QKind = 'mcq' | 'multi' | 'numerical';
export type QStatus = 'needs_review' | 'ready' | 'ungraded' | 'rejected';
export type CbtSubject = Exclude<Subject, 'General'>;

/** {option} for an MCQ, {options} for a multi-correct, {value} for a numerical. */
export type QAnswer = { option: 0 | 1 | 2 | 3 } | { options: number[] } | { value: number };

export interface BankQuestion {
  id: string;
  sourceId: string;
  number: string | null;
  kind: QKind;
  /** Text with inline LaTeX ($…$, $$…$$) and figure tokens ([[fig:N]]). */
  body: string;
  /** Four, for an MCQ; null for a numerical. Same markup as `body`. */
  options: string[] | null;
  answer: QAnswer | null;
  /** Paths in the private `qbank` bucket, or `pyq:<paper>/<file>` in the shared `pyq` bucket. */
  figures: string[];
  subject: CbtSubject;
  classId: 11 | 12 | null;
  chapter: string | null;
  topic: string | null;
  year: number | null;
  shift: string | null;
  difficulty: number | null;
  confidence: number | null;
  status: QStatus;
  textHash: string;
  /** Shared bank: words to search the web with for a solution. Arrives with the answers, never before. */
  searchText?: string | null;
  /** Shared bank: which set it came from (absent: NTA), and what to call the paper when it has no NTA shift. */
  source?: string;
  label?: string | null;
  /** Shared bank: the exams whose mocks it suits ('mains', 'bitsat', 'mhtcet', 'advanced'). */
  exams?: string[];
}

export interface BankSource {
  id: string;
  name: string;
  fileHash: string;
  pages: number | null;
  extractor: string | null;
  createdAt: string;
}

/* ── Papers ── */

export type PaperKind = 'full' | 'subject' | 'chapters' | 'shift' | 'style' | 'custom';

/** The exams the shared bank holds real questions of. */
export type MixExam = 'mains' | 'advanced';

/** A mock in another exam's pattern (styles.ts). */
export type StyleId = 'bitsat' | 'mhtcet' | 'advanced';

export interface ChapterRef { classId: 11 | 12; subject: CbtSubject; chapter: string }

export type PaperSpec =
  /** `count` absent: NTA's own size (75, or 25 for a subject). Set by practice. */
  | { kind: 'full'; count?: number }
  | { kind: 'subject'; subject: CbtSubject; count?: number }
  | { kind: 'chapters'; chapters: ChapterRef[]; count: number; /** The questions that ran out of time in another paper, again with no cap. */ retry?: true }
  /** A real NTA paper (`2026-0402-S1`), sat as it was set. Shared bank only. */
  | { kind: 'shift'; paper: string }
  | { kind: 'style'; style: StyleId }
  /** The student's own test: so many from each exam, on these subjects, or on these chapters if any are named. */
  | { kind: 'custom'; mix: Record<MixExam, number>; subjects: CbtSubject[]; chapters: ChapterRef[] };

/** `partial`: a multi-correct with some right options and no wrong one earns 1 mark for each. */
export interface Marking { right: number; wrong: number; partial?: true }

export interface Section {
  subject: CbtSubject;
  kind: QKind;
  /** What the blueprint asked for; `ids.length` is what the bank could give. */
  want: number;
  ids: string[];
  /** Custom tests: the exam these questions are from. */
  from?: MixExam;
  /** This section's own marking; absent means the paper's. */
  marking?: Marking;
}

/** `mock`: answers after the paper, against the clock. `practice`: any size, no overall clock, each answer checked as you go. */
export type PaperMode = 'mock' | 'practice';

/** Seconds a question: the same for all, or by subject. */
export type Cap = number | Partial<Record<CbtSubject, number>>;

export interface Blueprint {
  exam: 'mains';
  /** Absent on papers made before modes existed: those are mocks. Fixed at creation. */
  mode?: PaperMode;
  spec: PaperSpec;
  durationMins: number;
  /** Seconds allowed on each question; absent means no cap. Either mode. See cap.ts. */
  capSecs?: Cap;
  marking: Marking;
  /** Timed halves (MHT CET): each opens when the one before it ends. */
  parts?: { subjects: CbtSubject[]; mins: number }[];
  sections: Section[];
  /** What the generator had to bend to build this paper. Shown before it starts. */
  notes: string[];
}

/** NTA's five palette states. */
export type RespStatus = 'nv' | 'na' | 'ans' | 'mr' | 'amr';

export interface Resp {
  /** The *saved* answer: an option index, the picked indexes in order (multi), or the typed number as a string. */
  a: number | string | number[] | null;
  s: RespStatus;
  /** Milliseconds spent on the question, across every visit. */
  t: number;
  /** Visits. */
  v: number;
  /** Practice: how the pick did once its answer was seen. The question is locked and its time stops. */
  c?: 'right' | 'partial' | 'wrong';
}

export interface SubjectScore {
  subject: CbtSubject;
  marks: number;
  max: number;
  correct: number;
  incorrect: number;
  /** Multi-corrects with some of the marks. */
  partial?: number;
  unattempted: number;
}

export interface PaperScore {
  marks: number;
  max: number;
  subjects: SubjectScore[];
}

/** `private`: the student's own bank (cbt.sql). `pyq`: the shared NTA bank (pyq.sql). */
export type PaperBank = 'private' | 'pyq';

export interface CbtPaper {
  /** The time cap picked on a real shift's start screen (null: off). Already applied to `blueprint`. */
  capChoice?: Cap | null;
  id: string;
  bank: PaperBank;
  name: string;
  kind: PaperKind;
  blueprint: Blueprint;
  seed: number;
  questionIds: string[];
  responses: Record<string, Resp>;
  startedAt: string | null;
  /** Time the paper was open and on screen. The clock counts this, not wall time, so it pauses while you are away. Null on papers from before it existed. */
  usedMs: number | null;
  submittedAt: string | null;
  score: PaperScore | null;
  mockId: string | null;
  createdAt: string;
}

export const markingOf = (b: Blueprint, s: Section): Marking => s.marking ?? b.marking;

export const modeOf = (p: { blueprint: Blueprint }): PaperMode => p.blueprint.mode ?? 'mock';
