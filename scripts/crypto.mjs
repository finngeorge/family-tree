import { webcrypto as wc } from "node:crypto";
const ITER = 250000;
const b64 = (u8) => Buffer.from(u8).toString("base64");
async function key(pw, salt) {
  const base = await wc.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveKey"]);
  return wc.subtle.deriveKey({ name: "PBKDF2", salt, iterations: ITER, hash: "SHA-256" }, base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}
export async function encrypt(obj, pw) {
  const salt = wc.getRandomValues(new Uint8Array(16)), iv = wc.getRandomValues(new Uint8Array(12));
  const ct = await wc.subtle.encrypt({ name: "AES-GCM", iv }, await key(pw, salt), new TextEncoder().encode(JSON.stringify(obj)));
  return { v: 1, iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)) };
}
export async function decrypt(env, pw) {
  const k = await key(pw, Buffer.from(env.salt, "base64"));
  const pt = await wc.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(env.iv, "base64") }, k, Buffer.from(env.ct, "base64"));
  return JSON.parse(new TextDecoder().decode(pt));
}
