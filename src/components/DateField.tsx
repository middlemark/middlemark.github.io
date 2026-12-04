import { useEffect, useRef, useState } from 'react';
import { formatDate, maskDate, parseDate } from '../i18n/date';
import { useT } from '../i18n';

/**
 * A dd/mm/yyyy date field in every language, instead of the browser's date picker (which
 * follows the device's format). The 📅 button still opens the device's calendar.
 */
export function DateField({
  value,
  onChange,
  max,
  min,
  id,
  label,
}: {
  /** yyyy-mm-dd, or empty. */
  value: string;
  onChange: (iso: string) => void;
  max?: string;
  min?: string;
  id?: string;
  label?: string;
}) {
  const m = useT();
  const [text, setText] = useState(formatDate(value));
  const [bad, setBad] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // Follow changes made elsewhere (another trip selected, the calendar, "Today").
  const shown = useRef(value);
  useEffect(() => {
    if (value !== shown.current) {
      shown.current = value;
      setText(formatDate(value));
      setBad(false);
    }
  }, [value]);

  const inRange = (iso: string) => (!max || iso <= max) && (!min || iso >= min);
  const commit = (iso: string) => {
    shown.current = iso;
    onChange(iso);
  };

  return (
    <span className={`date-field ${bad ? 'bad' : ''}`}>
      <input
        id={id}
        aria-label={label}
        inputMode="numeric"
        dir="ltr"
        placeholder={m.common.datePlaceholder}
        value={text}
        aria-invalid={bad}
        onChange={(e) => {
          const next = e.target.value.length > text.length ? maskDate(e.target.value) : e.target.value;
          setText(next);
          const iso = parseDate(next);
          if (iso && inRange(iso)) {
            setBad(false);
            commit(iso);
          } else if (!next.trim()) {
            setBad(false);
            commit('');
          }
        }}
        onBlur={(e) => {
          const typed = e.currentTarget.value;
          const iso = parseDate(typed);
          // Leave a mistyped date visible and marked, rather than silently dropping it.
          setBad(!!typed.trim() && !(iso && inRange(iso)));
          if (iso && inRange(iso)) setText(formatDate(iso));
        }}
      />
      <button
        type="button"
        className="icon date-pick"
        aria-label={m.common.pickDate}
        title={m.common.pickDate}
        onClick={() => {
          const p = picker.current;
          if (!p) return;
          try {
            p.showPicker();
          } catch {
            p.focus();
            p.click();
          }
        }}
      >
        📅
      </button>
      <input
        ref={picker}
        type="date"
        className="date-native"
        tabIndex={-1}
        aria-hidden="true"
        value={value}
        max={max}
        min={min}
        onChange={(e) => {
          commit(e.target.value);
          setText(formatDate(e.target.value));
          setBad(false);
        }}
      />
    </span>
  );
}
