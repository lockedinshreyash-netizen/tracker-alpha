/* ── Two checks the model is not trusted with ──
   Pure. `strayNumbers` finds numbers in a reply that are in neither the facts
   nor the student's own words. While the chat is being tested they are shown
   under the reply, because "does it make numbers up" is the thing the test is
   for. A number can be honest and still stray ("do 20 questions" is advice),
   so the label says so and nothing is blocked.

   `needsHelp` looks for signs of self-harm in what the student typed, before
   anything is sent. It would rather fire once too often. */

const WORDS: Record<string, number> = {
  two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
};

const DATE = /\b\d{4}-\d{2}-\d{2}\b/g;

/** Every number in a text; "1h 30m" is read as 1.5 as well as 1 and 30. */
export const numbersIn = (text: string): number[] => {
  const out: number[] = [];
  // A date gives its parts: "2026-12-20" allows "20 December" and "2026".
  const rest = text.replace(DATE, d => { d.split('-').forEach(p => out.push(Number(p))); return ' '; })
    .replace(/(\d),(?=\d{2,3}\b)/g, '$1');
  for (const m of rest.matchAll(/(\d+)\s*h(?:ours?|rs?)?\s*(?:and\s*)?(\d+)\s*m/gi)) out.push(Number(m[1]) + Number(m[2]) / 60);
  for (const m of rest.matchAll(/\d+(?:\.\d+)?/g)) out.push(Number(m[0]));
  for (const m of rest.toLowerCase().matchAll(/\b[a-z]+\b/g)) if (Object.hasOwn(WORDS, m[0])) out.push(WORDS[m[0]]);
  return out;
};

const NUM = `\\d+(?:\\.\\d+)?|${Object.keys(WORDS).join('|')}`;
const SPAN = new RegExp(`(?:\\b(${NUM})\\s*(?:to|or|-|–)\\s*)?\\b(${NUM})\\s*-?\\s*(h|hrs?|hours?|m|mins?|minutes?)\\b`, 'gi');
const value = (s: string) => WORDS[s.toLowerCase()] ?? Number(s);

/** Lengths of time in a text, in hours: "4 to 6 hours" is 4 and 6. */
const hoursIn = (text: string): number[] => {
  const out: number[] = [];
  const rest = text.replace(/(\d+)\s*h(?:ours?|rs?)?\s*(?:and\s*)?(\d+)\s*m(?:in(?:ute)?s?)?\b/gi, (_, a, b) => { out.push(Number(a) + Number(b) / 60); return ' '; });
  for (const [, from, to, unit] of rest.matchAll(SPAN)) {
    for (const n of [from, to]) if (n) out.push(/^h/i.test(unit) ? value(n) : value(n) / 60);
  }
  return out;
};

/** The numbers in `reply` with no source, in the order said, each once. */
export const strayNumbers = (reply: string, sources: string[]): number[] => {
  const known = sources.flatMap(numbersIn);
  /* Said another way is not made up: 7.6 rounded to 8, or 1.5 hours as 90
     minutes (and back). */
  const backed = (n: number) => known.some(k =>
    Math.abs(k - n) < 0.051 || (Number.isInteger(n) && Math.round(k) === n) || Math.abs(k * 60 - n) < 0.6 || Math.abs(k / 60 - n) < 0.051);
  // "1h 30m" backed as 1.5: its 1 and its 30 are not claims of their own.
  const text = reply.replace(/(\d+)\s*h(?:ours?|rs?)?\s*(?:and\s*)?(\d+)\s*m(?:in(?:ute)?s?)?/gi,
    (all, a, b) => (backed(Number(a) + Number(b) / 60) ? ' ' : all))
    // List numbering is not a claim either.
    .replace(/^\s*\d+[.)]\s/gm, ' ');
  /* Hours need hours behind them. "Aim for 4 to 6 hours" once passed because
     the facts say "4 AM" and "Firewood saved: 6". */
  const spans = sources.flatMap(hoursIn);
  const loose = hoursIn(text).filter(n => n >= 1 && !spans.some(k => Math.abs(k - n) < 0.051 || (Number.isInteger(n) && Math.round(k) === n)));
  return [...new Set([...loose, ...numbersIn(text).filter(n => !backed(n))])].filter(n => n !== 1 && n !== 0).map(n => Number(n.toFixed(2)));
};

const HELP = [
  /\bkill(ing)?\s+my\s?self\b/, /\bsuicid/, /\bself[\s-]?harm/, /\b(hurt|harm|cut|cutting)(ing)?\s+my\s?self\b(?! some slack)/,
  /\bend(ing)?\s+(it all|my life|everything)\b/, /\b(want|wanna|going|ready|better)\s+(to\s+)?(die|be dead|disappear forever)\b/,
  /\b(don'?t|do not|dont)\s+(want|wanna)\s+to\s+(live|be alive|exist|wake up)\b/, /\bno (reason|point) (to|in) (live|living)\b/,
  /\bbetter off (dead|without me)\b/, /\b(gonna|wanna|to|might|should)\s+kms\b/, /\bend myself\b/,
  // Hindi, as it is typed on a phone.
  /\bmar\s?(na|jaa?na|jau|jaun|jaunga|jaungi)\b/, /\bkhud\s?ku?shi\b/, /\bjee?na (nahi|nhi|nahin)\b/, /\bjaan de\b/,
  /मरना|आत्महत्या|ख़?ुदकुशी|जीना नहीं/,
];

export const needsHelp = (text: string): boolean => {
  const t = text.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, ' ');
  return HELP.some(r => r.test(t));
};

/** Written by a person, never by the model. */
export const HELP_MESSAGE = `This matters more than any exam, and you don't have to deal with it alone.

Please talk to someone now:
• Tele-MANAS: call 14416. Free, any time, day or night, in many Indian languages.
• If you are in danger right now, call 112.

Then tell someone you trust: a parent, a friend, a teacher. You can say just "I'm not okay."

The studying can wait.`;
