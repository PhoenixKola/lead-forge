import { type ReactNode, useState } from 'react';
import { atNine, relativeDay, toLocalInput } from '../lib/format.ts';
import { Button } from './button.tsx';
import { Popover } from './controls.tsx';

function presets(now = new Date()) {
  const toMonday = (8 - now.getDay()) % 7 || 7;
  return [
    { label: 'Tomorrow', iso: atNine(1, now) },
    { label: 'In 3 days', iso: atNine(3, now) },
    { label: 'Next Monday', iso: atNine(toMonday, now) },
    { label: 'In 2 weeks', iso: atNine(14, now) },
  ];
}

export function FollowUpPicker({
  value,
  onChange,
  trigger,
}: {
  value: string | null;
  onChange: (iso: string | null) => void;
  trigger: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [custom, setCustom] = useState('');
  const choose = (iso: string | null) => {
    onChange(iso);
    setOpen(false);
  };
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setCustom(toLocalInput(value));
      }}
      trigger={trigger}
      className="w-64"
    >
      <div className="flex flex-col">
        {presets().map(({ label, iso }) => (
          <button
            key={label}
            type="button"
            onClick={() => choose(iso)}
            className="flex items-center justify-between rounded-md px-2.5 py-2 text-left hover:bg-hover"
          >
            {label}
            <span className="text-sm text-ink-3">{label === 'Tomorrow' ? '09:00' : relativeDay(iso)}</span>
          </button>
        ))}
      </div>
      <form
        className="mt-2 flex gap-2 border-t border-line pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (custom) choose(new Date(custom).toISOString());
        }}
      >
        <input
          type="datetime-local"
          aria-label="Date and time"
          value={custom}
          onChange={(event) => setCustom(event.target.value)}
          className="field min-w-0 flex-1 px-2 text-sm"
        />
        <Button type="submit" disabled={!custom}>
          Set
        </Button>
      </form>
      {value && (
        <Button variant="ghost" size="sm" className="mt-2 w-full" onClick={() => choose(null)}>
          Clear follow-up
        </Button>
      )}
    </Popover>
  );
}
