/**
 * What the bot remembers of the chat: only complete question → answer pairs. A question that failed (timed out,
 * offline…) stays on screen but isn't sent, because Gemini needs the turns to alternate (a question can't follow a
 * question) and the memory has to start with a question. No DOM here, so it's tested in Node.
 */
export interface Turn {
  role: "user" | "model";
  text: string;
}

export function modelHistory<T extends Turn>(chat: T[], maxPairs = 10): T[] {
  const pairs: T[] = [];
  for (let i = 0; i < chat.length - 1; i++) {
    const q = chat[i];
    const a = chat[i + 1];
    if (q.role === "user" && q.text.trim() && a.role === "model" && a.text.trim() && a.text.trim() !== "…") {
      pairs.push(q, a);
      i++;
    }
  }
  return pairs.slice(-2 * maxPairs);
}
