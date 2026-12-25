import React from 'react';
import { BankQuestion } from './types';
import { creditsFor } from './sources';

/** The credit line for a set of questions, each open set linked to its page and licence. */
const Credits = ({ questions, className }: { questions: Iterable<BankQuestion | undefined>; className: string }) => (
  <p className={className}>
    {creditsFor(questions).map((c, i) => (
      <React.Fragment key={c.text}>
        {i > 0 && ' '}
        {c.url ? <a href={c.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">{c.text}</a> : c.text}
      </React.Fragment>
    ))}
  </p>
);

export default Credits;
