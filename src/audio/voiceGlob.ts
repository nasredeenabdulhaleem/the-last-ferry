/**
 * The real list of recordings. Vite fills this in when it builds: every sound
 * file under assets/audio/voices/ becomes an entry (path -> URL), with no code
 * change. With an empty folder the list is simply empty.
 */
export const VOICE_FILE_URLS: Record<string, string> = import.meta.glob<string>(
  '../../assets/audio/voices/**/*.{ogg,m4a,mp3,wav}',
  { query: '?url', import: 'default', eager: true },
);
