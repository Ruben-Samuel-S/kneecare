import { useEffect, useRef, useState } from 'react';
import { Textarea } from '@/components/ui/textarea';
import { db, updateSessionNotes } from '@/data';

const SAVE_DELAY_MS = 800;

/** Therapist notes, saved automatically while typing. Printed as plain text. */
export function SessionNotes({ sessionId, initial }: { sessionId: number; initial: string }) {
  const [text, setText] = useState(initial);
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(text);

  const save = async (value: string) => {
    setState('saving');
    try {
      await updateSessionNotes(db, sessionId, value);
      setState('saved');
    } catch {
      setState('error');
    }
  };

  // Save any pending edit when leaving the page.
  useEffect(
    () => () => {
      if (timer.current) {
        clearTimeout(timer.current);
        void updateSessionNotes(db, sessionId, latest.current);
      }
    },
    [sessionId],
  );

  const onChange = (value: string) => {
    setText(value);
    latest.current = value;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      timer.current = null;
      void save(value);
    }, SAVE_DELAY_MS);
  };

  return (
    <div className="flex flex-col gap-2">
      <Textarea
        aria-label="Therapist notes"
        value={text}
        onChange={(e) => onChange(e.target.value)}
        rows={4}
        maxLength={2000}
        placeholder="Observations, changes to the brace, plan for next session…"
        className="print:hidden"
      />
      <p className="hidden text-sm whitespace-pre-wrap print:block">{text || 'No notes.'}</p>
      <p className="text-xs text-muted-foreground print:hidden" role="status" aria-live="polite">
        {state === 'saving'
          ? 'Saving…'
          : state === 'saved'
            ? 'Notes saved on this device'
            : state === 'error'
              ? 'Could not save the notes'
              : 'Notes save automatically'}
      </p>
    </div>
  );
}
