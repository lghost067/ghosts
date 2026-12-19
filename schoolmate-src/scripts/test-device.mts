/** Checks what "Sign out and remove my data from this device" and deleting an account leave behind: npm run test:device. */
import { forgetAccount, forgetDevice } from "../lib/deviceKeys";

let failed = 0;
const ok = (cond: boolean, what: string) => {
  console.log(`${cond ? "✓" : "✗"} ${what}`);
  if (!cond) failed++;
};
const fakeStorage = (entries: Record<string, string>) => {
  const m = new Map(Object.entries(entries));
  return { m, get length() { return m.size; }, key: (i: number) => [...m.keys()][i] ?? null, removeItem: (k: string) => void m.delete(k) };
};
const everything = {
  "schoolmate:v1": "{semester}", "schoolmate:sync": "{}", "schoolmate:access": '{"uid":"u1","status":"approved"}',
  "schoolmate:bot-chat:u1": "[chat]", "schoolmate:bot-count:u1": "{}", "schoolmate:bot-chat:u2": "[other chat]",
  "schoolmate:bot-share": "true", "schoolmate:bot-debug": "1", "schoolmate:bot-model": "x", "schoolmate:device": "d",
  "schoolmate:hide-backup": "1", "schoolmate:intro-day": "2026-12-19", "schoolmate:exam-prompt:2026-09-07": "1",
  "ghostcut:project": "keep me", "other-site": "keep me too",
};

let s = fakeStorage(everything);
const gone = forgetDevice(s, ["schoolmate:v1"]);
ok([...s.m.keys()].sort().join() === ["ghostcut:project", "other-site", "schoolmate:v1"].sort().join(), `sign out + remove: every Schoolmate entry goes (${gone.length}), the data key is kept to be reset`);
ok(!s.m.has("schoolmate:bot-chat:u1") && !s.m.has("schoolmate:bot-chat:u2") && !s.m.has("schoolmate:access"), "…bot chats (every account's) and the remembered approval included");
ok(s.m.get("ghostcut:project") === "keep me", "…GhostCut's and other sites' entries are left alone");

s = fakeStorage(everything);
forgetAccount(s, "u1");
ok(!s.m.has("schoolmate:bot-chat:u1") && !s.m.has("schoolmate:bot-count:u1") && !s.m.has("schoolmate:access"), "deleting account u1: its bot chat, count and the remembered approval go");
ok(s.m.has("schoolmate:bot-chat:u2") && s.m.has("schoolmate:v1"), "…another account's chat and the semester data stay");

console.log(failed ? `\n${failed} FAILED` : "\nAll good");
process.exit(failed ? 1 : 0);
