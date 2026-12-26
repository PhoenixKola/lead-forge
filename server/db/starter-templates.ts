import type { TemplateInput } from '../../shared/schemas.ts';

export const STARTER_TEMPLATES: TemplateInput[] = [
  {
    name: 'Website intro (English)',
    channel: 'whatsapp',
    subject: '',
    body: `Hi {contact}, I came across {name} on Google Maps while looking for {category} businesses in {city}. You have {rating} stars from {reviews} reviews, but I couldn't find a website.

I build simple, fast websites for local businesses. Would you like to see a free example made for {name}?`,
  },
  {
    name: 'Primo contatto sito web (Italiano)',
    channel: 'whatsapp',
    subject: '',
    body: `Buongiorno {contact}, ho trovato {name} su Google Maps cercando attività a {city}. Avete {rating} stelle con {reviews} recensioni, ma non ho trovato un sito web.

Realizzo siti semplici e veloci per attività locali. Le andrebbe di vedere un esempio gratuito fatto per {name}?`,
  },
  {
    name: 'Kontakti i parë për faqe web (Shqip)',
    channel: 'whatsapp',
    subject: '',
    body: `Përshëndetje {contact}, e gjeta {name} në Google Maps duke kërkuar biznese në {city}. Keni {rating} yje nga {reviews} vlerësime, por nuk gjeta një faqe web.

Unë ndërtoj faqe web të thjeshta dhe të shpejta për biznese lokale. A dëshironi të shihni një shembull falas për {name}?`,
  },
  {
    name: 'Website intro (Email)',
    channel: 'email',
    subject: 'A website for {name}',
    body: `Hi {contact},

I found {name} on Google Maps while looking for {category} businesses in {city}. Customers clearly rate you ({rating} stars from {reviews} reviews), but there is no website for them to land on.

I build simple, fast websites for local businesses. I'd be glad to put together a free example for you to look at.

Is that worth a quick reply?`,
  },
];
