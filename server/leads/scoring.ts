import type { Lead, ScoreReason } from '../../shared/types.ts';

export type Scorable = Pick<
  Lead,
  | 'website'
  | 'social_url'
  | 'phone'
  | 'phone_type'
  | 'whatsapp'
  | 'email'
  | 'instagram'
  | 'rating'
  | 'review_count'
  | 'priority'
>;

/**
 * 0–100: how worthwhile this business is to approach about a website.
 * Need (25) + reachability (30) + proven demand (30) + reputation (15), nudged by priority.
 */
export function scoreLead(lead: Scorable): { score: number; reasons: ScoreReason[] } {
  const reasons: ScoreReason[] = [];
  const add = (points: number, label: string) => {
    if (points) reasons.push({ points, label });
  };

  if (!lead.website)
    add(lead.social_url ? 25 : 22, lead.social_url ? 'Only a social page, no website' : 'No website');

  let reach = 0;
  const reachBy = (points: number, label: string) => {
    const granted = Math.min(points, 30 - reach);
    reach += granted;
    add(granted, label);
  };
  if (lead.phone_type === 'mobile') reachBy(18, 'Mobile number, likely on WhatsApp');
  else if (lead.phone) reachBy(10, 'Phone number');
  if (lead.whatsapp) reachBy(8, 'WhatsApp confirmed');
  if (lead.email) reachBy(8, 'Email address');
  if (lead.instagram) reachBy(6, 'Instagram profile');

  const reviews = lead.review_count || 0;
  // Logarithmic: 10 reviews ≈ 12 points, 100 ≈ 23, 400+ hits the cap.
  if (reviews)
    add(
      Math.min(30, Math.round(Math.log10(1 + reviews) * 11.5)),
      `${reviews.toLocaleString('en')} Google reviews`,
    );

  if (lead.rating && reviews >= 3) {
    const points = lead.rating >= 4.7 ? 15 : lead.rating >= 4.3 ? 11 : lead.rating >= 3.8 ? 6 : 0;
    add(points, `Rated ${lead.rating.toFixed(1)}`);
  }

  if (lead.priority === 'high') add(10, 'You marked it high priority');
  if (lead.priority === 'low') add(-15, 'You marked it low priority');

  const total = reasons.reduce((sum, reason) => sum + reason.points, 0);
  return { score: Math.max(0, Math.min(100, total)), reasons: reasons.sort((a, b) => b.points - a.points) };
}
