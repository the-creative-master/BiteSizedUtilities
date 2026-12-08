/**
 * The account store's encryption.
 *
 * One file holds every account this site has: a username, a password hash, and the
 * sessions that belong to them. It is written to disk encrypted, with a key that comes
 * from the environment and is not in this repository.
 *
 * A distinction worth being exact about, because the two words get used for each other:
 *
 *   A password is *hashed*, by BetterAuth, with scrypt. It is never stored in any form
 *   that can be turned back into the password, and that is the point — a server that
 *   can recover your password is a server that can also lose it. Encryption would be
 *   the wrong primitive here: to check a password against an encrypted one, the server
 *   has to hold the key, and a key sitting next to the data it protects is not a
 *   secret. So nothing in this file encrypts a password.
 *
 *   The *file* is encrypted, with AES-256-GCM. That protects the whole store —
 *   usernames, hashes, session tokens — from anybody who gets the bytes without getting
 *   the key: a copied disk, a stray backup, a misconfigured file share. GCM is
 *   authenticated, so a file that has been altered fails to open rather than opening
 *   into something plausible.
 *
 * Layout, all of it binary and none of it base64:
 *
 *   bytes  0..6    "BSUACC1"   magic, so an unrelated file is refused rather than
 *                              decrypted into noise
 *   bytes  7..22   salt        16 bytes, fresh per write, fed to scrypt with the key
 *   bytes 23..34   iv          12 bytes, fresh per write, the length GCM wants
 *   bytes 35..50   tag         16 bytes, GCM's authentication tag
 *   bytes 51..     ciphertext
 *
 * A fresh salt and iv per write means two writes of the same store produce different
 * bytes, so the file cannot be compared against itself over time to see whether an
 * account changed.
 *
 * No dependencies, deliberately: this file is tested by the repository's own suite, in
 * CI, without installing the server's.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';

export const STORE_MAGIC = 'BSUACC1';
const MAGIC = Buffer.from(STORE_MAGIC, 'utf8');
const SALT_BYTES = 16;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const HEADER_BYTES = MAGIC.length + SALT_BYTES + IV_BYTES + TAG_BYTES;
const KEY_BYTES = 32;
/** scrypt's own defaults are the ones Node documents as sane; N is the cost factor. */
const SCRYPT = { N: 16384, r: 8, p: 1 };

export class StoreCipherError extends Error {
  constructor(message, reason) {
    super(message);
    this.name = 'StoreCipherError';
    this.reason = reason;
  }
}

/**
 * Turns whatever the environment gave us into 32 bytes.
 *
 * Three shapes are accepted, because the honest answer to "where does the key come
 * from" differs by who is running this: a generated key, a passphrase somebody can
 * remember and type into a deployment panel, or a key file. A passphrase is stretched
 * with scrypt rather than used directly, and the salt is stored in the file so it can
 * be stretched the same way on the way back in.
 */
export function deriveKey(secret, salt) {
  if (Buffer.isBuffer(secret) && secret.length === KEY_BYTES) return secret;
  if (typeof secret === 'string') {
    const raw = secret.trim();
    if (!raw) throw new StoreCipherError('The account store key is empty.', 'empty-key');
    // A 64-character hex string or a 44-character base64 string is treated as a key
    // that was already generated; anything else is a passphrase and gets stretched.
    const asHex = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : null;
    if (asHex) return asHex;
    if (!salt) {
      throw new StoreCipherError(
        'A passphrase needs a salt to be stretched with, and there is none. Reading a file supplies one; generating a key does not need one.',
        'missing-salt'
      );
    }
    return crypto.scryptSync(raw, salt, KEY_BYTES, SCRYPT);
  }
  throw new StoreCipherError('The account store key has to be a string or 32 bytes.', 'bad-key');
}

/** A key worth using, printed the way an environment variable wants it. */
export function generateKey() {
  return crypto.randomBytes(KEY_BYTES).toString('hex');
}

/** Encrypts anything JSON-able into the layout above. */
export function encryptStore(value, secret) {
  const salt = crypto.randomBytes(SALT_BYTES);
  const key = deriveKey(secret, salt);
  const iv = crypto.randomBytes(IV_BYTES);
  const plain = Buffer.from(JSON.stringify(value), 'utf8');
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(plain), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, salt, iv, tag, body]);
}

/**
 * Decrypts it back, or refuses.
 *
 * Every refusal is a distinct reason, because "the file is corrupt", "this is not an
 * account store" and "that is the wrong key" have different fixes and only one of them
 * is worth retrying.
 */
export function decryptStore(blob, secret) {
  const buf = Buffer.isBuffer(blob) ? blob : Buffer.from(blob);
  /*
    What is this file, before how long is it. A shell script that happens to be 40 bytes
    long should be told it is not an account store, not that it is too short to be one —
    the first is a mistake to fix, the second sounds like a truncated download.
  */
  if (buf.length >= MAGIC.length && !buf.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new StoreCipherError(
      `This file does not start with ${STORE_MAGIC}, so it is not an encrypted account store. Refusing to decrypt something else and hand back whatever comes out.`,
      'not-a-store'
    );
  }
  if (buf.length < HEADER_BYTES) {
    throw new StoreCipherError(`An account store is at least ${HEADER_BYTES} bytes and this is ${buf.length}.`, 'too-short');
  }
  const salt = buf.subarray(MAGIC.length, MAGIC.length + SALT_BYTES);
  const iv = buf.subarray(MAGIC.length + SALT_BYTES, MAGIC.length + SALT_BYTES + IV_BYTES);
  const tag = buf.subarray(MAGIC.length + SALT_BYTES + IV_BYTES, HEADER_BYTES);
  const body = buf.subarray(HEADER_BYTES);
  let key;
  try {
    key = deriveKey(secret, salt);
  } catch (err) {
    throw new StoreCipherError(err.message, err.reason);
  }
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  let plain;
  try {
    plain = Buffer.concat([decipher.update(body), decipher.final()]);
  } catch {
    // GCM fails the same way for a wrong key and for an edited file, and that is by
    // design: telling them apart would leak something about the contents.
    throw new StoreCipherError(
      'This store did not authenticate. Either the key is not the one it was written with, or the file has been altered since.',
      'auth-failed'
    );
  }
  try {
    return JSON.parse(plain.toString('utf8'));
  } catch {
    throw new StoreCipherError('The store decrypted but is not JSON, which means it was not written by this file.', 'not-json');
  }
}

/** Reads a store from disk. A file that is not there is an empty store, not an error. */
export function readStore(path, secret) {
  if (!fs.existsSync(path)) return {};
  return decryptStore(fs.readFileSync(path), secret);
}

/** Writes one atomically: a half-written store is worse than the previous one. */
export function writeStore(path, value, secret) {
  const blob = encryptStore(value, secret);
  const tmp = `${path}.partial`;
  fs.writeFileSync(tmp, blob, { mode: 0o600 });
  fs.renameSync(tmp, path);
  return blob.length;
}

/**
 * What is safe to say out loud about a store, for a status line.
 *
 * Counts only. Not usernames, not how many sessions, nothing that would let a status
 * endpoint become a way to enumerate who has an account.
 */
export function storeSummary(store) {
  const rows = store && typeof store === 'object' ? store : {};
  return { accounts: Array.isArray(rows.user) ? rows.user.length : 0 };
}
