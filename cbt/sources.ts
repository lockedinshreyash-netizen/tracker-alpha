/* ── Where the shared bank's questions come from ──
   One credit per source, shown wherever its questions are. The keys match the
   CHECK on pyq_questions.source (supabase/pyq.sql) and scripts/pyq/datasets.py. */

import { BankQuestion } from './types';
import { NTA_CREDIT } from './generate';

export interface Credit { text: string; url?: string }

const PW: Credit = { text: 'JEE Main 2025 Maths in text: PhysicsWallahAI, Apache-2.0.', url: 'https://huggingface.co/datasets/PhysicsWallahAI/JEE-Main-2025-Math' };
const CK: Credit = { text: 'Shift names and answer checks: CK0607, Apache-2.0.', url: 'https://huggingface.co/datasets/CK0607/2025-Jee-Mains-Question' };
const BENCH: Credit = { text: 'JEE Advanced questions: JEEBench, MIT licence.', url: 'https://huggingface.co/datasets/daman1209arora/jeebench' };

export const creditsFor = (questions: Iterable<BankQuestion | undefined>): Credit[] => {
  const used = new Set<string>();
  for (const q of questions) if (q) used.add(q.source ?? 'nta');
  return [
    ...(used.has('nta') ? [{ text: NTA_CREDIT }] : []),
    ...(used.has('pw') || used.has('ck') ? [PW, CK] : []),
    ...(used.has('jeebench') ? [BENCH] : []),
  ];
};

/** Said beside an answer that is not off NTA's own key. */
export const answerNote = (q: BankQuestion): string | null =>
  q.source === 'pw' || q.source === 'ck' ? 'Answer from an open question set, not NTA’s own page.'
    : q.source === 'jeebench' ? 'Answer as given in the JEEBench set.' : null;
