export const LIMITS = {
  maxWords: 100,
  maxWordLength: 32,
  maxPlayers: 8,
  maxNameLength: 18,
  /** Time between pressing go and the count-in starting. */
  leadMs: 700,
  /** Late words are still taken this long after the last bar. */
  graceMs: 6000,
  /** The session cap asked of AssemblyAI; 60 s is the lowest it accepts. */
  tokenSessionSeconds: 60,
  tokenExpiresSeconds: 60,
  maxAudioBytes: 3_000_000,
  audioDays: 30,
  staleRoomDays: 45,
  /** How long the crowd can vote, from the end of the second verse. */
  voteMs: 30_000,
  /** How long the rapper who is up has to start before the battle is off. */
  startByMs: 5 * 60_000,
  /** Goes at the mic per rapper: the verse, and one more if it was empty or broke. */
  goes: 2,
};
