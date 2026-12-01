// Verify an updater signature the way the updater does, with node:crypto alone.
// Tauri's `.sig` and `.pub` files are base64 of minisign's text form. An "ED"
// signature is Ed25519 over the file's BLAKE2b-512 digest, and a second
// signature covers the first one plus the trusted comment. Anything else is
// rejected.

import { createHash, createPublicKey, verify } from "node:crypto";

/** The DER header that turns 32 raw bytes into an Ed25519 public key. */
const ED25519_SPKI = Buffer.from("302a300506032b6570032100", "hex");
const TRUSTED_PREFIX = "trusted comment: ";

export class SignatureRejected extends Error {
  override name = "SignatureRejected";
}

function reject(why: string): never {
  throw new SignatureRejected(why);
}

function lines(outer: string): string[] {
  const text = Buffer.from(outer.trim(), "base64").toString("utf8");
  if (!text.startsWith("untrusted comment:")) reject("not a minisign file.");
  return text.split("\n");
}

/** A base64 line of exactly `length` bytes. */
function field(line: string | undefined, length: number): Buffer {
  const bytes = Buffer.from(line ?? "", "base64");
  if (bytes.length !== length) reject("a minisign field has the wrong length.");
  return bytes;
}

/** The trusted comment of a signature that matches `data` under `publicKey`.
 * Throws otherwise. */
export function verifyUpdaterSignature(data: Uint8Array, signature: string, publicKey: string): string {
  const keyBytes = field(lines(publicKey)[1], 42);
  if (keyBytes.toString("latin1", 0, 2) !== "Ed") reject("the public key is not an Ed25519 key.");
  const [, signatureLine, commentLine, globalLine] = lines(signature);
  const signed = field(signatureLine, 74);
  if (signed.toString("latin1", 0, 2) !== "ED") reject("only prehashed (ED) signatures are accepted.");
  if (!signed.subarray(2, 10).equals(keyBytes.subarray(2, 10))) reject("signed by a different key.");
  const key = createPublicKey({
    key: Buffer.concat([ED25519_SPKI, keyBytes.subarray(10)]),
    format: "der",
    type: "spki",
  });
  const fileSignature = signed.subarray(10);
  const digest = createHash("blake2b512").update(data).digest();
  if (!verify(null, digest, key, fileSignature)) reject("the signature does not match the file.");
  if (!commentLine?.startsWith(TRUSTED_PREFIX)) reject("the trusted comment is missing.");
  const comment = commentLine.slice(TRUSTED_PREFIX.length);
  if (!verify(null, Buffer.concat([fileSignature, Buffer.from(comment)]), key, field(globalLine, 64)))
    reject("the trusted comment's signature does not match.");
  return comment;
}
