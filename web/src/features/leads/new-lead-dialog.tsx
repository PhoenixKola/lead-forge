import type { LeadCreate } from '@shared/schemas.ts';
import { useOpenLead } from '../../lib/hooks.ts';
import { useCreateLead } from '../../lib/queries.ts';
import { Button } from '../../ui/button.tsx';
import { Dialog, Field, Input } from '../../ui/controls.tsx';

const FIELDS = [
  { name: 'category', label: 'Category', placeholder: 'Dentist' },
  { name: 'phone', label: 'Phone', placeholder: '+39 …' },
  { name: 'city', label: 'City' },
  { name: 'country', label: 'Country' },
  { name: 'email', label: 'Email' },
  { name: 'website', label: 'Website or social page' },
] as const;

export function NewLeadDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const create = useCreateLead();
  const [, openLead] = useOpenLead();
  const submit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const input = Object.fromEntries(new FormData(event.currentTarget)) as LeadCreate;
    create.mutate(input, {
      onSuccess: (lead) => {
        onClose();
        openLead(lead.id);
      },
    });
  };
  return (
    <Dialog open={open} onClose={onClose} title="Add a lead">
      <form onSubmit={submit} className="grid grid-cols-2 gap-4">
        <Field label="Company name" className="col-span-2">
          <Input name="name" required autoFocus />
        </Field>
        {FIELDS.map(({ name, label, ...rest }) => (
          <Field key={name} label={label} className="max-sm:col-span-2">
            <Input name={name} {...rest} />
          </Field>
        ))}
        <div className="col-span-2 flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" disabled={create.isPending}>
            Add lead
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
