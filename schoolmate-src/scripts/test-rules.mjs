// Checks firebase/firestore.rules (invite-only) against the Firestore emulator.
// Needs Java and: npm install --no-save --legacy-peer-deps @firebase/rules-unit-testing
// Run: npm run test:rules   (= firebase emulators:exec --only firestore "node scripts/test-rules.mjs")
import { assertFails, assertSucceeds, initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { readFileSync } from "node:fs";

let failed = 0;
const check = async (what, p) => {
  try {
    await p;
    console.log(`✓ ${what}`);
  } catch (e) {
    failed++;
    console.log(`✗ ${what}\n    ${String(e.message || e).split("\n")[0]}`);
  }
};
const yes = (what, p) => check(what, assertSucceeds(p));
const no = (what, p) => check(what, assertFails(p));

const env = await initializeTestEnvironment({
  projectId: "demo-schoolmate",
  firestore: { rules: readFileSync(new URL("../firebase/firestore.rules", import.meta.url), "utf8"), host: "127.0.0.1", port: 8080 },
});
await env.withSecurityRulesDisabled((ctx) => setDoc(doc(ctx.firestore(), "admins/owner"), { role: "owner" }));

const owner = env.authenticatedContext("owner").firestore();
const kev = env.authenticatedContext("kev").firestore();
const ann = env.authenticatedContext("ann").firestore();
const nobody = env.unauthenticatedContext().firestore();
const req = (p = {}) => ({ email: "kev@example.com", name: "Kevin", note: "BBIT, Strathmore", status: "pending", requestedAt: 1, ...p });
const data = { json: "{}", updatedAt: 1, deviceId: "d", schema: 1 };

console.log("Signed out");
await no("can't read anyone's request", getDoc(doc(nobody, "access/kev")));
await no("can't ask for access", setDoc(doc(nobody, "access/kev"), req()));
await no("can't read or write synced data", setDoc(doc(nobody, "users/kev"), data));

console.log("\nA stranger asking");
await yes("can check whether they're the owner (they aren't)", getDoc(doc(kev, "admins/kev")));
await no("can't make themselves an owner", setDoc(doc(kev, "admins/kev"), { role: "owner" }));
await no("can't sync before approval", setDoc(doc(kev, "users/kev"), data));
await no("can't read synced data before approval", getDoc(doc(kev, "users/kev")));
await no("can't ask as already approved", setDoc(doc(kev, "access/kev"), req({ status: "approved" })));
await no("can't ask for someone else", setDoc(doc(kev, "access/ann"), req()));
await no("can't sneak in extra fields", setDoc(doc(kev, "access/kev"), { ...req(), admin: true }));
await no("can't send a note over 280 characters", setDoc(doc(kev, "access/kev"), req({ note: "x".repeat(281) })));
await yes("can ask for access (pending)", setDoc(doc(kev, "access/kev"), req()));
await yes("can see their own request", getDoc(doc(kev, "access/kev")));
await no("can't approve themselves", updateDoc(doc(kev, "access/kev"), { status: "approved" }));
await no("can't see other people's requests", getDoc(doc(kev, "access/ann")));
await no("can't list requests", getDocs(collection(kev, "access")));

console.log("\nThe owner");
await yes("can check they're the owner", getDoc(doc(owner, "admins/owner")));
await yes("can sync their own data (no request needed)", setDoc(doc(owner, "users/owner"), data));
await yes("can list every request", getDocs(collection(owner, "access")));
await no("can't change what someone wrote (only status / decidedAt)", updateDoc(doc(owner, "access/kev"), { email: "x@y.z" }));
await no("can't set a made-up status", updateDoc(doc(owner, "access/kev"), { status: "vip" }));
await yes("can approve", updateDoc(doc(owner, "access/kev"), { status: "approved", decidedAt: 2 }));
await no("can't read Kevin's synced data", getDoc(doc(owner, "users/kev")));

console.log("\nApproved");
await yes("Kevin can sync now", setDoc(doc(kev, "users/kev"), data));
await yes("…and read it back", getDoc(doc(kev, "users/kev")));
await no("…but not someone else's", setDoc(doc(kev, "users/ann"), data));
await no("Ann (still not approved) can't sync", setDoc(doc(ann, "users/ann"), data));
await no("the data rules still apply (no extra fields)", setDoc(doc(kev, "users/kev"), { ...data, extra: 1 }));

console.log("\nRevoked, withdrawn");
await yes("the owner can revoke", updateDoc(doc(owner, "access/kev"), { status: "denied", decidedAt: 3 }));
await no("revoked: Kevin can't sync any more", setDoc(doc(kev, "users/kev"), data));
await no("revoked: Kevin can't read his synced data", getDoc(doc(kev, "users/kev")));
await no("Kevin can't delete Ann's request", deleteDoc(doc(kev, "access/ann")));
await yes("Kevin can withdraw his own request (to ask again)", deleteDoc(doc(kev, "access/kev")));
await yes("…and ask again (pending)", setDoc(doc(kev, "access/kev"), req({ requestedAt: 4 })));
await yes("the owner can delete a request", deleteDoc(doc(owner, "access/kev")));

await env.cleanup();
console.log(failed ? `\n${failed} FAILED` : "\nAll good");
process.exit(failed ? 1 : 0);
