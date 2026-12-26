import { Command } from 'cmdk';
import CalendarClock from 'lucide-react/icons/calendar-clock';
import ChartNoAxesColumn from 'lucide-react/icons/chart-no-axes-column';
import Flame from 'lucide-react/icons/flame';
import Radar from 'lucide-react/icons/radar';
import Settings from 'lucide-react/icons/settings';
import SunMoon from 'lucide-react/icons/sun-moon';
import Users from 'lucide-react/icons/users';
import { Dialog as RDialog } from 'radix-ui';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { useDebounced, useOpenLead } from '../../lib/hooks.ts';
import { useLeads } from '../../lib/queries.ts';
import { setTheme, useTheme } from '../../lib/theme.ts';
import { Heat, LeadImage } from '../../ui/lead-bits.tsx';

const PAGES = [
  { label: 'Leads', to: '/', icon: Users },
  { label: 'Today', to: '/today', icon: CalendarClock },
  { label: 'Start a session with new leads', to: '/session?status=new', icon: Flame },
  { label: 'Work through due follow-ups', to: '/session?follow=due', icon: Flame },
  { label: 'Discover new leads', to: '/discover', icon: Radar },
  { label: 'Insights', to: '/insights', icon: ChartNoAxesColumn },
  { label: 'Settings', to: '/settings', icon: Settings },
];
const ITEM =
  'flex h-11 cursor-pointer items-center gap-3 rounded-md px-3 aria-selected:bg-hover [&_svg]:size-4 [&_svg]:text-ink-2';
const GROUP =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-sm [&_[cmdk-group-heading]]:text-ink-3';

function Menu({ close }: { close: () => void }) {
  const [text, setText] = useState('');
  const q = useDebounced(text.trim(), 120);
  const { data: leads } = useLeads(q ? { q } : { status: 'interested' }, 'score_desc', 7);
  const navigate = useNavigate();
  const [, openLead] = useOpenLead();
  const theme = useTheme();
  const run = (action: () => void) => () => {
    close();
    action();
  };
  const actions = [
    ...PAGES.map(({ label, to, icon }) => ({ label, icon, go: () => navigate(to) })),
    { label: 'Switch theme', icon: SunMoon, go: () => setTheme(theme === 'dark' ? 'light' : 'dark') },
  ].filter(({ label }) => label.toLowerCase().includes(text.trim().toLowerCase()));

  return (
    <Command shouldFilter={false} loop>
      <Command.Input
        autoFocus
        value={text}
        onValueChange={setText}
        placeholder="Find a lead or jump to a page"
        className="h-13 w-full border-b border-line bg-transparent px-5 text-lg outline-none"
      />
      <Command.List className="max-h-96 overflow-y-auto p-2">
        <Command.Empty className="py-8 text-center text-ink-2">No matches</Command.Empty>
        {leads && leads.items.length > 0 && (
          <Command.Group heading={q ? 'Leads' : 'Interested leads'} className={GROUP}>
            {leads.items.map((lead) => (
              <Command.Item
                key={lead.id}
                value={lead.id}
                onSelect={run(() => openLead(lead.id))}
                className={ITEM}
              >
                <LeadImage lead={lead} className="size-7 !text-xs" />
                <span className="min-w-0 flex-1 truncate">
                  {lead.name} <span className="text-ink-2">{lead.city}</span>
                </span>
                <Heat score={lead.score} />
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {actions.length > 0 && (
          <Command.Group heading="Go to" className={GROUP}>
            {actions.map(({ label, icon: Icon, go }) => (
              <Command.Item key={label} value={label} onSelect={run(go)} className={ITEM}>
                <Icon /> {label}
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
    </Command>
  );
}

export function CommandMenu({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <RDialog.Root open={open} onOpenChange={onOpenChange}>
      <RDialog.Portal>
        <RDialog.Overlay className="fade fixed inset-0 z-50 bg-[rgb(6_8_10/0.6)]" />
        <RDialog.Content
          aria-describedby={undefined}
          className="pop fixed top-[14vh] left-1/2 z-50 w-[calc(100vw-2rem)] max-w-xl -translate-x-1/2 overflow-hidden rounded-xl border border-line-strong bg-raised shadow-float outline-none"
        >
          <RDialog.Title className="sr-only">Search LeadForge</RDialog.Title>
          <Menu close={() => onOpenChange(false)} />
        </RDialog.Content>
      </RDialog.Portal>
    </RDialog.Root>
  );
}
