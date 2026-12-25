/* ── Mocks in another exam's pattern ──
   Pure. Built from this bank's own questions, so they are "-style": the shape,
   the clock and the marking are the exam's, the questions are JEE's.

   BITSAT (official 2026 brochure): Physics 30, Chemistry 30, Maths 40, plus 30
   of English and Logical Reasoning this bank has none of; +3/−1; 3 hours for
   all 130 with no limit per part. The 100 here get the same pace.
   MHT CET (official 2026 brochure): 150 questions, Physics and Chemistry at 1
   mark in the first 90 minutes, then Maths at 2 marks in the next 90; no
   negatives. The 1-in-5 share of Class 11 is what coaching sites report.
   JEE Advanced changes its pattern every year, so this is a set in its spirit
   (one-correct, one-or-more-correct with partial marks, numerical), never "the"
   paper. Adding a style is one entry here. */

import { BankQuestion, CbtSubject, Marking, MixExam, QKind, StyleId } from './types';

export interface StylePlan {
  id: StyleId;
  name: string;
  /** What the home tile says. */
  blurb: string;
  /** Under the picker, before it starts. */
  about: string;
  minutes: number;
  /** Timed halves, in order; a subject opens only in its own. */
  parts?: { subjects: CbtSubject[]; mins: number }[];
  sections: { subject: CbtSubject; kind: QKind; want: number; marking: Marking; /** How many come from Class 11. */ class11?: number }[];
}

const PCM: CbtSubject[] = ['Physics', 'Chemistry', 'Maths'];
const BITSAT: Marking = { right: 3, wrong: -1 };

export const STYLES: Record<StyleId, StylePlan> = {
  bitsat: {
    id: 'bitsat', name: 'BITSAT-style', blurb: '100 quick MCQs. +3 / −1.',
    about: 'Physics 30, Chemistry 30, Maths 40, at BITSAT’s pace. The real one adds 30 English and Logical Reasoning questions, which aren’t here.',
    minutes: 138,
    sections: [
      { subject: 'Physics', kind: 'mcq', want: 30, marking: BITSAT },
      { subject: 'Chemistry', kind: 'mcq', want: 30, marking: BITSAT },
      { subject: 'Maths', kind: 'mcq', want: 40, marking: BITSAT },
    ],
  },
  mhtcet: {
    id: 'mhtcet', name: 'MHT CET-style', blurb: '150 MCQs in two halves. No negatives.',
    about: '90 minutes for Physics and Chemistry, then 90 for Maths. Maths is 2 marks a question. Nothing is cut for a wrong answer. Mostly Class 12.',
    minutes: 180,
    parts: [{ subjects: ['Physics', 'Chemistry'], mins: 90 }, { subjects: ['Maths'], mins: 90 }],
    sections: PCM.map(subject => ({ subject, kind: 'mcq' as const, want: 50, class11: 10, marking: { right: subject === 'Maths' ? 2 : 1, wrong: 0 } })),
  },
  advanced: {
    id: 'advanced', name: 'Advanced-style', blurb: '48 hard ones, with partial marks.',
    about: 'Past JEE Advanced questions: one correct, one or more correct, and numerical. The real pattern changes every year, so this is a set, not a real paper. Some topics may have left the syllabus.',
    minutes: 180,
    sections: PCM.flatMap(subject => [
      { subject, kind: 'mcq' as const, want: 4, marking: { right: 3, wrong: -1 } },
      { subject, kind: 'multi' as const, want: 6, marking: { right: 4, wrong: -2, partial: true as const } },
      { subject, kind: 'numerical' as const, want: 6, marking: { right: 4, wrong: 0 } },
    ]),
  },
};
/* ── Custom tests: a mix of exams ──
   Only exams this bank has real questions of. BITSAT and MHT CET are patterns
   here, not sources, so they are not offered as one. Each question keeps its
   own exam's marking and pace, and roughly its exam's share of each type. */
export const MIX: Record<MixExam, { name: string; minsEach: number; types: { kind: QKind; share: number; marking: Marking }[] }> = {
  mains: {
    name: 'JEE Main', minsEach: 2.4,
    types: [{ kind: 'mcq', share: 4, marking: { right: 4, wrong: -1 } }, { kind: 'numerical', share: 1, marking: { right: 4, wrong: -1 } }],
  },
  advanced: {
    name: 'JEE Advanced', minsEach: 3.75,
    types: STYLES.advanced.sections.filter(s => s.subject === 'Physics').map(s => ({ kind: s.kind, share: s.want, marking: s.marking })),
  },
};
export const MIX_EXAMS = Object.keys(MIX) as MixExam[];
/** Which exam a question is from. */
export const examOf = (q: BankQuestion): MixExam => (q.exams?.includes('advanced') ? 'advanced' : 'mains');

export const STYLE_IDS = Object.keys(STYLES) as StyleId[];

/** Whether a question may appear in a style's mock. Speed exams use filed questions only: an unfiled one may be off today's syllabus. */
export const suits = (q: BankQuestion, id: StyleId): boolean =>
  !!q.exams?.includes(id) && (id === 'advanced' || (!!q.chapter && !!q.classId));

/** The bank holds a whole one. Until then it isn't offered. */
export const styleReady = (questions: BankQuestion[], id: StyleId): boolean =>
  STYLES[id].sections.every(s => {
    const here = questions.filter(q => q.subject === s.subject && q.kind === s.kind && suits(q, id));
    const eleven = here.filter(q => q.classId === 11).length;
    return s.class11 === undefined ? here.length >= s.want : eleven >= s.class11 && here.length - eleven >= s.want - s.class11;
  });
