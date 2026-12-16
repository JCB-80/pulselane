export const providers = ['APPLE','GOOGLE','KAKAO','LINE','TELEGRAM','DISCORD'] as const;
export type SocialProvider = typeof providers[number];

export function providersFor(region:string): SocialProvider[] {
  const base: SocialProvider[] = ['APPLE','GOOGLE'];
  switch (region.toUpperCase()) {
    case 'KR': return [...base,'KAKAO'];
    case 'JP': case 'TW': case 'TH': return [...base,'LINE'];
    case 'ID': return [...base,'LINE','TELEGRAM'];
    case 'RU': case 'UA': case 'KZ': case 'UZ': return [...base,'TELEGRAM'];
    default: return [...base,'DISCORD','TELEGRAM'];
  }
}

export function normalizeNickname(raw:unknown): string {
  if (typeof raw!=='string' || raw.length>128 || /[^\p{L}\p{M}\p{N} ._-]/u.test(raw)) return '';
  const name=raw.normalize('NFC').trim().replace(/ +/g,' ');
  if (!/^[\p{L}\p{N}]/u.test(name) || Array.from(name).length>16 || /^guest(?:[-_ ]?\d*)$/i.test(name)) return '';
  return name;
}
