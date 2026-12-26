import { MESSAGE_FIELDS } from '@shared/messages.ts';
import type { TemplateInput } from '@shared/schemas.ts';
import type { Backup, Template } from '@shared/types.ts';
import { useMutation } from '@tanstack/react-query';
import Plus from 'lucide-react/icons/plus';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { api } from '../../lib/api.ts';
import { ago, plural } from '../../lib/format.ts';
import {
  queryClient,
  refreshLeads,
  useBackups,
  useHealth,
  useOverview,
  useTemplates,
} from '../../lib/queries.ts';
import { setTheme, useTheme } from '../../lib/theme.ts';
import { Button } from '../../ui/button.tsx';
import { Dialog, Field, Input, Select, Textarea } from '../../ui/controls.tsx';
import { PageHeader, Panel } from '../../ui/layout.tsx';

const Section = ({
  title,
  hint,
  action,
  children,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  children?: ReactNode;
}) => (
  <Panel className="p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="max-w-xl">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        {hint && <p className="mt-0.5 text-ink-2">{hint}</p>}
      </div>
      {action}
    </div>
    {children && <div className="mt-4">{children}</div>}
  </Panel>
);

const BLANK: TemplateInput = { name: '', channel: 'whatsapp', subject: '', body: '' };

function TemplateEditor({ template, onClose }: { template: Template | null; onClose: () => void }) {
  const [draft, setDraft] = useState<TemplateInput>(template ?? BLANK);
  const done = () => {
    queryClient.invalidateQueries({ queryKey: ['templates'] });
    onClose();
  };
  const fail = (error: Error) => toast.error(error.message);
  const save = useMutation({
    mutationFn: () =>
      template ? api.put(`/templates/${template.id}`, draft) : api.post('/templates', draft),
    onSuccess: done,
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: () => api.delete(`/templates/${template?.id}`),
    onSuccess: done,
    onError: fail,
  });
  const set = (values: Partial<TemplateInput>) => setDraft((current) => ({ ...current, ...values }));
  return (
    <Dialog open onClose={onClose} title={template ? 'Edit template' : 'New template'}>
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate();
        }}
      >
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_10rem]">
          <Field label="Name">
            <Input required value={draft.name} onChange={(event) => set({ name: event.target.value })} />
          </Field>
          <Field label="Channel">
            <Select
              label="Channel"
              value={draft.channel}
              onChange={(channel) => channel && set({ channel })}
              options={[
                { value: 'whatsapp', label: 'WhatsApp' },
                { value: 'email', label: 'Email' },
              ]}
            />
          </Field>
        </div>
        {draft.channel === 'email' && (
          <Field label="Subject">
            <Input value={draft.subject} onChange={(event) => set({ subject: event.target.value })} />
          </Field>
        )}
        <Field label="Message">
          <Textarea
            required
            value={draft.body}
            onChange={(event) => set({ body: event.target.value })}
            className="!min-h-52"
          />
        </Field>
        <div className="flex flex-wrap items-center gap-1.5 text-sm text-ink-2">
          Insert
          {MESSAGE_FIELDS.map((field) => (
            <button
              key={field}
              type="button"
              onClick={() => set({ body: `${draft.body}{${field}}` })}
              className="num rounded-sm bg-raised px-1.5 py-0.5 hover:bg-hover hover:text-ink"
            >
              {`{${field}}`}
            </button>
          ))}
        </div>
        <div className="flex justify-between">
          {template ? (
            <Button variant="danger" onClick={() => remove.mutate()}>
              Delete
            </Button>
          ) : (
            <span />
          )}
          <Button type="submit" variant="primary" disabled={save.isPending}>
            Save template
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export default function SettingsPage() {
  const theme = useTheme();
  const { data: templates = [] } = useTemplates();
  const { data: backups = [] } = useBackups();
  const { data: health } = useHealth();
  const { data: overview } = useOverview();
  const [editing, setEditing] = useState<Template | 'new' | null>(null);
  const [emptying, setEmptying] = useState(false);

  const backup = useMutation({
    mutationFn: () => api.post<Backup>('/backups'),
    onSuccess: () => {
      toast.success('Backup created');
      queryClient.invalidateQueries({ queryKey: ['backups'] });
    },
    onError: (error) => toast.error(error.message),
  });
  const emptyTrash = useMutation({
    mutationFn: () => api.delete<{ count: number }>('/trash'),
    onSuccess: ({ count }) => {
      toast(`${plural(count, 'lead')} deleted for good`);
      refreshLeads();
    },
    onError: (error) => toast.error(error.message),
  });
  const trashed = overview?.trashed ?? 0;

  return (
    <>
      <PageHeader title="Settings" />
      <div className="max-w-4xl space-y-4 px-4 pb-8 lg:px-8">
        <Section
          title="Message templates"
          hint="Used when you contact a lead by WhatsApp or email. Placeholders are filled in for you."
          action={
            <Button onClick={() => setEditing('new')}>
              <Plus /> New template
            </Button>
          }
        >
          <ul className="-mx-2">
            {templates.map((template) => (
              <li key={template.id}>
                <button
                  type="button"
                  onClick={() => setEditing(template)}
                  className="flex w-full items-baseline gap-4 rounded-md px-2 py-2 text-left hover:bg-raised"
                >
                  <span className="shrink-0 font-medium">{template.name}</span>
                  <span className="truncate text-sm text-ink-2">{template.body}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>

        <Section
          title="Backups"
          hint="Your leads live in data/leadforge.db on this computer. Backups are saved next to it in data/backups."
          action={
            <Button onClick={() => backup.mutate()} disabled={backup.isPending}>
              Back up now
            </Button>
          }
        >
          {backups.length ? (
            <ul className="space-y-1.5">
              {backups.slice(0, 5).map((item) => (
                <li key={item.filename} className="flex justify-between gap-4 text-sm">
                  <span className="num truncate text-ink-2">{item.filename}</span>
                  <span className="shrink-0">
                    {ago(item.created_at)}, {(item.size / 1_048_576).toFixed(1)} MB
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-ink-2">No backups yet.</p>
          )}
        </Section>

        <Section
          title="Trash"
          hint={
            trashed
              ? `${plural(trashed, 'lead')} in the trash. They are deleted for good after 30 days and will not be found again until then.`
              : 'The trash is empty. Leads you delete stay here for 30 days.'
          }
          action={
            trashed > 0 && (
              <Button variant="danger" onClick={() => setEmptying(true)}>
                Empty trash
              </Button>
            )
          }
        />

        <Section
          title="Scraper"
          hint={
            health?.scraper.online
              ? `Running at ${health.scraper.url}.`
              : 'Offline. Start Docker Desktop, then run the command below in the LeadForge folder.'
          }
        >
          {health && !health.scraper.online && (
            <code className="num block rounded-md bg-raised px-3 py-2 text-sm select-all">
              npm run scraper:start
            </code>
          )}
        </Section>

        <Section
          title="Appearance"
          action={
            <Select
              label="Theme"
              value={theme}
              onChange={(next) => next && setTheme(next)}
              options={[
                { value: 'dark', label: 'Dark' },
                { value: 'light', label: 'Light' },
              ]}
              className="!w-32"
            />
          }
        />
        <p className="px-1 text-sm text-ink-3">
          {health && `LeadForge ${health.version} on Node ${health.node}`}
        </p>
      </div>
      {editing && (
        <TemplateEditor template={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />
      )}
      <Dialog
        open={emptying}
        onClose={() => setEmptying(false)}
        title="Empty the trash?"
        description={`${plural(trashed, 'lead')} and their notes will be deleted for good. This cannot be undone.`}
      >
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setEmptying(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              emptyTrash.mutate();
              setEmptying(false);
            }}
          >
            Delete for good
          </Button>
        </div>
      </Dialog>
    </>
  );
}
