import type { Channel } from '@shared/domain.ts';
import { fillMessage } from '@shared/messages.ts';
import type { Lead, Template } from '@shared/types.ts';
import clsx from 'clsx';
import Globe from 'lucide-react/icons/globe';
import Mail from 'lucide-react/icons/mail';
import MapPin from 'lucide-react/icons/map-pin';
import Phone from 'lucide-react/icons/phone';
import { useEffect, useState } from 'react';
import { instagramLink, mailLink, phoneLink, whatsappLink } from '../../lib/format.ts';
import { useTemplates } from '../../lib/queries.ts';
import { InstagramIcon, WhatsAppIcon } from '../../ui/brand-icons.tsx';
import { Button, LinkButton } from '../../ui/button.tsx';
import { Dialog, Field, Input, Select, Textarea } from '../../ui/controls.tsx';

const LAST_TEMPLATE = 'leadforge-template-';

function Composer({
  lead,
  channel,
  onClose,
  onSent,
}: {
  lead: Lead;
  channel: 'whatsapp' | 'email';
  onClose: () => void;
  onSent: (channel: Channel) => void;
}) {
  const { data: templates = [] } = useTemplates();
  const usable = templates.filter((template) => template.channel === channel);
  const [templateId, setTemplateId] = useState(() => localStorage.getItem(LAST_TEMPLATE + channel) ?? '');
  const [subject, setSubject] = useState('');
  const [text, setText] = useState('');
  const [missing, setMissing] = useState<string[]>([]);
  const chosen = usable.find((template) => template.id === templateId) ?? usable[0];

  const load = (template: Template) => {
    const body = fillMessage(template.body, lead);
    const head = fillMessage(template.subject, lead);
    setText(body.text);
    setSubject(head.text);
    setMissing([...new Set([...body.missing, ...head.missing])]);
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: refill only when the template or lead changes, never over edits
  useEffect(() => {
    if (chosen) load(chosen);
  }, [chosen?.id, lead.id]);

  const href = channel === 'whatsapp' ? whatsappLink(lead, text) : mailLink(lead, subject, text);
  return (
    <Dialog
      open
      onClose={onClose}
      title={channel === 'whatsapp' ? `WhatsApp ${lead.name}` : `Email ${lead.name}`}
    >
      <div className="space-y-4">
        {usable.length > 0 && (
          <Field label="Template">
            <Select
              label="Template"
              value={chosen?.id ?? ''}
              onChange={(id) => {
                setTemplateId(id);
                localStorage.setItem(LAST_TEMPLATE + channel, id);
              }}
              options={usable.map((template) => ({ value: template.id, label: template.name }))}
            />
          </Field>
        )}
        {channel === 'email' && (
          <Field label="Subject">
            <Input value={subject} onChange={(event) => setSubject(event.target.value)} />
          </Field>
        )}
        <Field label="Message">
          <Textarea value={text} onChange={(event) => setText(event.target.value)} className="!min-h-56" />
        </Field>
        {missing.length > 0 && (
          <p className="text-sm text-amber">
            This lead has no {missing.join(' or ')}. Read the message through before sending.
          </p>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <LinkButton
            variant="primary"
            external={channel === 'whatsapp'}
            href={href}
            onClick={() => {
              onSent(channel);
              onClose();
            }}
          >
            {channel === 'whatsapp' ? 'Open in WhatsApp' : 'Open in email app'}
          </LinkButton>
        </div>
      </div>
    </Dialog>
  );
}

/** Every way to reach a lead. `onReach` fires with the channel once a call or message has been started. */
export function ContactActions({
  lead,
  onReach,
  composing,
  setComposing,
  large = false,
}: {
  lead: Lead;
  onReach: (channel: Channel) => void;
  composing: 'whatsapp' | 'email' | null;
  setComposing: (channel: 'whatsapp' | 'email' | null) => void;
  large?: boolean;
}) {
  const size = large ? 'lg' : 'md';
  const whatsapp = whatsappLink(lead);
  const phone = phoneLink(lead);
  const instagram = instagramLink(lead.instagram);
  const primaryIsWhatsapp = Boolean(whatsapp);
  return (
    <div
      className={clsx('flex flex-wrap gap-2', large && 'justify-center max-sm:[&>*]:grow max-sm:[&>*]:px-3')}
    >
      {whatsapp && (
        <Button variant="primary" size={size} onClick={() => setComposing('whatsapp')}>
          <WhatsAppIcon /> WhatsApp
        </Button>
      )}
      {phone && (
        <LinkButton
          variant={primaryIsWhatsapp ? 'secondary' : 'primary'}
          size={size}
          href={phone}
          onClick={() => onReach('phone')}
        >
          <Phone /> Call
        </LinkButton>
      )}
      {lead.email && (
        <Button size={size} onClick={() => setComposing('email')}>
          <Mail /> Email
        </Button>
      )}
      {instagram && (
        <LinkButton size={size} external href={instagram} onClick={() => onReach('instagram')}>
          <InstagramIcon /> Instagram
        </LinkButton>
      )}
      {(lead.website || lead.social_url) && (
        <LinkButton variant="ghost" size={size} external href={lead.website || lead.social_url}>
          <Globe /> {lead.website ? 'Website' : 'Social page'}
        </LinkButton>
      )}
      {lead.maps_url && (
        <LinkButton variant="ghost" size={size} external href={lead.maps_url}>
          <MapPin /> Maps
        </LinkButton>
      )}
      {composing && (
        <Composer lead={lead} channel={composing} onClose={() => setComposing(null)} onSent={onReach} />
      )}
    </div>
  );
}
