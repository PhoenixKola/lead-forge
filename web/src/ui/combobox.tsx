import clsx from 'clsx';
import { type ReactNode, useId, useState } from 'react';

interface Props<T> {
  value: string;
  onType: (text: string) => void;
  onPick: (option: T) => void;
  options: T[];
  render: (option: T) => ReactNode;
  keyOf: (option: T) => string;
  label: string;
  placeholder?: string;
  className?: string;
}

/** A free-text input with suggestions: anything typed is valid, options are a shortcut. */
export function Combobox<T>({
  value,
  onType,
  onPick,
  options,
  render,
  keyOf,
  label,
  placeholder,
  className,
}: Props<T>) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const shown = open && options.length > 0;
  const pick = (option: T) => {
    onPick(option);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className={clsx('relative', className)}>
      <input
        role="combobox"
        aria-label={label}
        aria-expanded={shown}
        aria-controls={id}
        aria-autocomplete="list"
        aria-activedescendant={shown && active >= 0 ? `${id}-${active}` : undefined}
        autoComplete="off"
        placeholder={placeholder}
        value={value}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onChange={(event) => {
          onType(event.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false);
          if (!shown) return;
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const step = event.key === 'ArrowDown' ? 1 : -1;
            setActive((active + step + options.length) % options.length);
          }
          if (event.key === 'Enter' && active >= 0) {
            event.preventDefault();
            pick(options[active]!);
          }
        }}
        className="field h-11 text-lg"
      />
      {shown && (
        <div
          id={id}
          role="listbox"
          aria-label={label}
          className="pop absolute inset-x-0 top-full z-20 mt-1 max-h-72 overflow-y-auto rounded-lg border border-line bg-raised p-1 shadow-float"
        >
          {options.map((option, index) => (
            // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard selection happens on the input
            <div
              key={keyOf(option)}
              id={`${id}-${index}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === active}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(option)}
              onMouseEnter={() => setActive(index)}
              className={clsx('rounded-md px-2.5 py-2', index === active && 'bg-hover')}
            >
              {render(option)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
