import clsx from 'clsx';
import Check from 'lucide-react/icons/check';
import ChevronDown from 'lucide-react/icons/chevron-down';
import X from 'lucide-react/icons/x';
import {
  Checkbox as RCheckbox,
  Dialog as RDialog,
  Popover as RPopover,
  Select as RSelect,
  Switch as RSwitch,
} from 'radix-ui';
import type { ComponentProps, ReactNode } from 'react';
import { Button } from './button.tsx';

const ANY = '__any';

interface SelectProps<T extends string> {
  value: T | '';
  onChange: (value: T | '') => void;
  options: readonly { value: T; label: string }[];
  label: string;
  /** Adds an empty choice with this wording. */
  empty?: string;
  className?: string;
}

export function Select<T extends string>({
  value,
  onChange,
  options,
  label,
  empty,
  className,
}: SelectProps<T>) {
  const all = empty === undefined ? options : [{ value: ANY, label: empty }, ...options];
  return (
    <RSelect.Root value={value || ANY} onValueChange={(next) => onChange(next === ANY ? '' : (next as T))}>
      <RSelect.Trigger
        aria-label={label}
        className={clsx(
          'field flex items-center justify-between gap-2 text-left',
          !value && 'text-ink-2',
          className,
        )}
      >
        <span className="truncate">
          <RSelect.Value />
        </span>
        <ChevronDown className="size-4 shrink-0 text-ink-3" />
      </RSelect.Trigger>
      <RSelect.Portal>
        <RSelect.Content
          position="popper"
          sideOffset={4}
          className="pop z-60 max-h-80 min-w-(--radix-select-trigger-width) overflow-hidden rounded-lg border border-line bg-raised shadow-float"
        >
          <RSelect.Viewport className="p-1">
            {all.map((option) => (
              <RSelect.Item
                key={option.value}
                value={option.value}
                className="flex items-center justify-between gap-6 rounded-md px-2.5 py-1.5 outline-none data-highlighted:bg-hover"
              >
                <RSelect.ItemText>{option.label}</RSelect.ItemText>
                <RSelect.ItemIndicator>
                  <Check className="size-4 text-ember" />
                </RSelect.ItemIndicator>
              </RSelect.Item>
            ))}
          </RSelect.Viewport>
        </RSelect.Content>
      </RSelect.Portal>
    </RSelect.Root>
  );
}

export function Switch({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the Radix switch button is the labelled control
    <label className="flex cursor-pointer items-start gap-3">
      <RSwitch.Root
        checked={checked}
        onCheckedChange={onChange}
        className="mt-0.5 h-5 w-9 shrink-0 rounded-full border border-line-strong bg-raised p-px transition-colors data-[state=checked]:border-ember data-[state=checked]:bg-ember"
      >
        <RSwitch.Thumb className="block size-4 rounded-full bg-ink-3 transition-transform data-[state=checked]:translate-x-4 data-[state=checked]:bg-on-ember" />
      </RSwitch.Root>
      <span>
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-sm text-ink-2">{hint}</span>}
      </span>
    </label>
  );
}

export function Checkbox({
  checked,
  onChange,
  label,
}: {
  checked: boolean | 'indeterminate';
  onChange: () => void;
  label: string;
}) {
  return (
    <RCheckbox.Root
      checked={checked}
      onCheckedChange={onChange}
      aria-label={label}
      className="grid size-4.5 place-items-center rounded-sm border border-line-strong transition-colors hover:border-ink-3 data-[state=checked]:border-ember data-[state=checked]:bg-ember data-[state=indeterminate]:border-ember data-[state=indeterminate]:bg-ember"
    >
      <RCheckbox.Indicator className="text-on-ember">
        {checked === 'indeterminate' ? (
          <span className="block h-0.5 w-2.5 bg-on-ember" />
        ) : (
          <Check className="size-3.5" strokeWidth={3} />
        )}
      </RCheckbox.Indicator>
    </RCheckbox.Root>
  );
}

export function Popover({
  trigger,
  children,
  align = 'start',
  className,
  open,
  onOpenChange,
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: 'start' | 'end' | 'center';
  className?: string;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <RPopover.Root open={open} onOpenChange={onOpenChange}>
      <RPopover.Trigger asChild>{trigger}</RPopover.Trigger>
      <RPopover.Portal>
        <RPopover.Content
          align={align}
          sideOffset={6}
          collisionPadding={12}
          className={clsx(
            'pop z-60 rounded-lg border border-line bg-raised p-3 shadow-float outline-none',
            className,
          )}
        >
          {children}
        </RPopover.Content>
      </RPopover.Portal>
    </RPopover.Root>
  );
}

export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  wide = false,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children: ReactNode;
  wide?: boolean;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={(next) => !next && onClose()}>
      <RDialog.Portal>
        <RDialog.Overlay className="fade fixed inset-0 z-50 bg-[rgb(6_8_10/0.6)]" />
        <RDialog.Content
          {...(description ? {} : { 'aria-describedby': undefined })}
          className={clsx(
            'pop fixed top-[12vh] left-1/2 z-50 max-h-[80vh] w-[calc(100vw-2rem)] -translate-x-1/2 overflow-y-auto rounded-xl border border-line bg-panel p-6 shadow-float outline-none',
            wide ? 'max-w-3xl' : 'max-w-lg',
          )}
        >
          <div className="mb-5 pr-10">
            <div>
              <RDialog.Title className="font-display text-xl font-semibold">{title}</RDialog.Title>
              {description && (
                <RDialog.Description className="mt-1 text-ink-2">{description}</RDialog.Description>
              )}
            </div>
          </div>
          {children}
          {/* Last in the DOM so that opening a dialog focuses its first field. */}
          <RDialog.Close asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Close" className="absolute top-5 right-4">
              <X />
            </Button>
          </RDialog.Close>
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}

export function Field({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is always passed as a child
    <label className={clsx('block', className)}>
      <span className="mb-1.5 block text-sm font-medium text-ink-2">{label}</span>
      {children}
    </label>
  );
}

export const Input = ({ className, ...props }: ComponentProps<'input'>) => (
  <input className={clsx('field', className)} {...props} />
);

export const Textarea = ({ className, ...props }: ComponentProps<'textarea'>) => (
  <textarea className={clsx('field h-auto min-h-24 resize-y py-2', className)} {...props} />
);

export const Kbd = ({ children }: { children: ReactNode }) => (
  <kbd className="num inline-grid h-5 min-w-5 place-items-center rounded-sm border border-line-strong px-1 text-xs text-ink-2">
    {children}
  </kbd>
);
