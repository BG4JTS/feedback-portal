const META_PREFIX = '<!-- gh-feedback-guest:';
const META_SUFFIX = ' -->';
const META_REGEX = /^<!-- gh-feedback-guest:(\{[^\n]*\}) -->\r?\n(?:> \*\*Guest Feedback\*\*[^\n]*\r?\n\r?\n)?/;

export interface GuestMeta {
  name: string;
}

export function formatGuestBody(rawBody: string, guestName: string): string {
  const safeName = guestName.trim().slice(0, 60) || 'Anonymous';
  const metaJson = JSON.stringify({ name: safeName });
  // Escape markdown control chars in the readable blockquote banner
  const displayBannerName = safeName.replace(/[\\`*_{}[\]()#+\-.!|<>]/g, '\\$&');
  const trimmedBody = rawBody.trim();
  return `${META_PREFIX}${metaJson}${META_SUFFIX}\n> **Guest Feedback** by **${displayBannerName}**\n\n${trimmedBody}`;
}

export function extractGuestMeta(body: string | null | undefined): {
  guest: GuestMeta | null;
  cleanBody: string;
} {
  if (!body) {
    return { guest: null, cleanBody: '' };
  }
  const match = body.match(META_REGEX);
  if (!match) {
    return { guest: null, cleanBody: body };
  }
  try {
    const parsed = JSON.parse(match[1]) as Partial<GuestMeta>;
    if (typeof parsed.name === 'string' && parsed.name.trim()) {
      return {
        guest: { name: parsed.name.trim().slice(0, 60) },
        cleanBody: body.slice(match[0].length),
      };
    }
  } catch {
    // Ignore malformed metadata
  }
  return { guest: null, cleanBody: body };
}
