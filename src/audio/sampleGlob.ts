/**
 * The real list of sound files. Vite fills this in when it builds: every
 * sound file under assets/audio/sfx/ becomes an entry (path -> URL), with no
 * code change. Only the addresses are in the program; a file itself is
 * fetched when the game first needs it, and never before the player's first
 * touch. With an empty or missing folder the list is simply empty.
 *
 * The naming rule is at the top of samples.ts.
 */
export const SFX_FILE_URLS: Record<string, string> = {
  // One level only: the one-shots, then the loops. Nothing deeper is looked at.
  ...import.meta.glob<string>('../../assets/audio/sfx/*.{ogg,m4a,mp3,wav}', { query: '?url', import: 'default', eager: true }),
  ...import.meta.glob<string>('../../assets/audio/sfx/loops/*.{ogg,m4a,mp3,wav}', { query: '?url', import: 'default', eager: true }),
};
