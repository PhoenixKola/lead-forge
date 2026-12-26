import { type Channel, OUTCOMES, type Outcome } from '@shared/domain.ts';
import type { Lead } from '@shared/types.ts';
import { toast } from 'sonner';
import { useLogContact, useUndoContact } from '../../lib/queries.ts';

/** Logs an outreach outcome with an undo that puts status, follow-up and last contact back as they were. */
export function useOutcome() {
  const log = useLogContact();
  const undo = useUndoContact();
  return {
    pending: log.isPending,
    record: (lead: Lead, outcome: Outcome, channel?: Channel, note?: string, onUndo?: () => void) =>
      log
        .mutateAsync({ id: lead.id, input: { outcome, channel, ...(note ? { note } : {}) } })
        .then((updated) => {
          const { status, follow_up_at, last_contacted_at } = lead;
          toast(`${lead.name}: ${OUTCOMES[outcome].label.toLowerCase()}`, {
            action: {
              label: 'Undo',
              onClick: () => {
                undo.mutate({ id: lead.id, previous: { status, follow_up_at, last_contacted_at } });
                onUndo?.();
              },
            },
          });
          return updated;
        }),
  };
}
