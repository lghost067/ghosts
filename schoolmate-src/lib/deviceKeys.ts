/**
 * Schoolmate's own entries in this browser's storage (everything starts with "schoolmate:"): the semester data,
 * sync and access memory, the bot's chats, counts and settings, small UI flags. Used to leave nothing behind on a
 * shared computer. No DOM here (it takes the storage), so it's tested in Node.
 */
export const PREFIX = "schoolmate:";

type StorageLike = Pick<Storage, "length" | "key" | "removeItem">;

function keysOf(storage: StorageLike): string[] {
  const out: string[] = [];
  for (let i = 0; i < storage.length; i++) {
    const k = storage.key(i);
    if (k?.startsWith(PREFIX)) out.push(k);
  }
  return out;
}

/** "Sign out and remove my data from this device": every Schoolmate entry, except `keep` (the data key, reset separately). */
export function forgetDevice(storage: StorageLike, keep: string[] = []): string[] {
  const gone = keysOf(storage).filter((k) => !keep.includes(k));
  gone.forEach((k) => storage.removeItem(k));
  return gone;
}

/** Deleting an account: that account's bot chat and daily count, and the remembered approval. */
export function forgetAccount(storage: StorageLike, uid: string): string[] {
  const gone = keysOf(storage).filter((k) => k === `${PREFIX}access` || k === `${PREFIX}bot-chat:${uid}` || k === `${PREFIX}bot-count:${uid}`);
  gone.forEach((k) => storage.removeItem(k));
  return gone;
}
