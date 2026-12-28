import { FormEvent, ReactNode, useRef, useState } from 'react';
import { Subject, Task, TaskColumn } from '../types';
import { getISTDateString } from '../utils';
import { DONE_VISIBLE, columnOf, columnTasks, dueLabel, dueState, openTasks, taskStyle } from './board';

/* The board as a plain tick-box list, for the pop-out window (drawn by
   today/PopoutTimer.tsx, styled in today/popoutCss.ts). The same tasks and the
   same mutators as the board, so a tick here IS a card moving to Done. Explicit
   prop types, not React.FC. */

interface Props {
  tasks: Task[];
  onAdd: (text: string, subject: Subject, column?: TaskColumn) => void;
  onMove: (id: string, column: TaskColumn, index: number) => void;
  /** The way over to the timer, with its clock while one is running. */
  footer: ReactNode;
}

export default function PopoutTasks({ tasks, onAdd, onMove, footer }: Props) {
  const [text, setText] = useState('');
  /* Where a card sat before it was ticked here, so unticking puts it back. */
  const cameFrom = useRef(new Map<string, { column: TaskColumn; index: number }>());
  const today = getISTDateString();

  /* Doing first, then To Do. Finished work stays for the day it was finished. */
  const open = openTasks(tasks);
  const done = columnTasks(tasks, 'done').filter(t => t.completedAt === today).slice(0, DONE_VISIBLE);

  const toggle = (task: Task) => {
    if (task.completed) {
      const back = cameFrom.current.get(task.id) ?? { column: 'todo' as const, index: 0 };
      cameFrom.current.delete(task.id);
      onMove(task.id, back.column, back.index);
      return;
    }
    const column = columnOf(task);
    cameFrom.current.set(task.id, { column, index: columnTasks(tasks, column).findIndex(t => t.id === task.id) });
    onMove(task.id, 'done', 0);
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    const value = text.trim();
    if (!value) return;
    onAdd(value, 'General', 'todo');
    setText('');
  };

  return (
    <>
      <div className="pl-h">
        <span>Focus tasks</span>
        <span>{open.length} left</span>
      </div>
      <div className="pl-l">
        {!open.length && <p className="po-m">{done.length ? 'All done.' : 'No tasks yet. Add one below.'}</p>}
        {[...open, ...done].map(task => {
          const due = task.completed ? null : dueLabel(task, today);
          return (
            <button key={task.id} role="checkbox" aria-checked={task.completed} title={task.text} onClick={() => toggle(task)}>
              <i style={task.completed ? undefined : { borderColor: taskStyle(task).dot }}>
                {task.completed && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5L20 7" /></svg>}
              </i>
              <span>{task.text}</span>
              {due
                ? <em className={dueState(task, today) === 'overdue' ? 'late' : undefined}>{due.toLowerCase()}</em>
                : columnOf(task) === 'doing' && <em>doing</em>}
            </button>
          );
        })}
      </div>
      <form className="pl-a" onSubmit={add}>
        <input value={text} onChange={e => setText(e.target.value)} placeholder="Add a task" aria-label="Add a task" autoComplete="off" />
        <button type="submit" aria-label="Add" disabled={!text.trim()}>+</button>
      </form>
      {footer}
    </>
  );
}
