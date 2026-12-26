import type { DuplicateCandidate } from '@shared/types.ts';
import { useMutation } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '../../lib/api.ts';
import { refreshLeads, useDuplicates } from '../../lib/queries.ts';
import { Button } from '../../ui/button.tsx';
import { Dialog } from '../../ui/controls.tsx';

const Side = ({
  title,
  item,
}: {
  title: string;
  item: Pick<DuplicateCandidate, 'name' | 'category' | 'address' | 'phone' | 'website'>;
}) => (
  <div className="min-w-0">
    <p className="text-sm text-ink-3">{title}</p>
    <p className="font-medium">{item.name}</p>
    {[item.category, item.address, item.phone, item.website].filter(Boolean).map((line) => (
      <p key={line} className="text-sm break-words text-ink-2">
        {line}
      </p>
    ))}
  </div>
);

export function DuplicatesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data = [] } = useDuplicates();
  const resolve = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'merge' | 'dismiss' | 'keep_both' }) =>
      api.post(`/discovery/duplicates/${id}/resolve`, { action }),
    onSettled: refreshLeads,
    onError: (error) => toast.error(error.message),
  });
  return (
    <Dialog
      open={open}
      onClose={onClose}
      wide
      title="Possible duplicates"
      description="These listings share a phone number and a similar name with a lead you already have, so they were held back."
    >
      {data.length === 0 && <p className="py-8 text-center text-ink-2">Nothing left to review.</p>}
      <ul className="space-y-3">
        {data.map((item) => (
          <li key={item.id} className="rounded-lg border border-line bg-raised p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Side title="Your lead" item={item.existing} />
              <Side title="New listing" item={item} />
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <Button
                size="sm"
                variant="ghost"
                onClick={() => resolve.mutate({ id: item.id, action: 'dismiss' })}
              >
                Ignore new listing
              </Button>
              <Button size="sm" onClick={() => resolve.mutate({ id: item.id, action: 'keep_both' })}>
                Keep both
              </Button>
              <Button
                size="sm"
                variant="primary"
                onClick={() => resolve.mutate({ id: item.id, action: 'merge' })}
              >
                Same business, merge
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
