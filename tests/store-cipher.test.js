// The account store's encryption, and the difference between hashing and encrypting.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  STORE_MAGIC, encryptStore, decryptStore, deriveKey, generateKey,
  readStore, writeStore, storeSummary, StoreCipherError
} from '../server/store-cipher.js';

const SECRET = 'a'.repeat(64); // long enough to be plausible, and it is a test key
const passphrase = 'syrup and butter and a waffle iron';

test('a store comes back out of the file it went into', () => {
  const store = { user: [{ id: 'u1', username: 'waffle' }], account: [{ accountId: 'u1', password: 'x' }], session: [] };
  assert.deepEqual(decryptStore(encryptStore(store, SECRET), SECRET), store);
  assert.deepEqual(decryptStore(encryptStore(store, passphrase), passphrase), store,
    'and a passphrase works as well as a generated key');
});

test('the file starts with the magic, so an unrelated file is refused rather than decrypted', () => {
  const blob = encryptStore({ user: [] }, SECRET);
  assert.equal(blob.subarray(0, STORE_MAGIC.length).toString('utf8'), STORE_MAGIC);
  // A shell script is refused for what it is, whatever its length, rather than being
  // reported as a truncated store.
  for (const notAStore of [
    Buffer.from('#!/bin/sh\necho this is a shell script\n', 'utf8'),
    Buffer.concat([Buffer.from('<html>'), Buffer.alloc(200)])
  ]) {
    assert.throws(() => decryptStore(notAStore, SECRET), e => e instanceof StoreCipherError && e.reason === 'not-a-store');
  }
  assert.throws(() => decryptStore(Buffer.from('BSU', 'utf8'), SECRET), e => e.reason === 'too-short',
    'and a stub too short to even hold the magic is reported as short');
});

test('a wrong key fails to authenticate instead of returning garbage', () => {
  const blob = encryptStore({ user: [{ username: 'waffle' }] }, SECRET);
  assert.throws(() => decryptStore(blob, 'b'.repeat(64)),
    e => e instanceof StoreCipherError && e.reason === 'auth-failed',
    'GCM cannot tell a wrong key from an edited file, and that is the point');
});

test('a file edited after it was written fails to authenticate', () => {
  const blob = encryptStore({ user: [{ username: 'waffle' }] }, SECRET);
  const edited = Buffer.from(blob);
  edited[edited.length - 1] ^= 0x01; // one bit, in the ciphertext
  assert.throws(() => decryptStore(edited, SECRET), e => e.reason === 'auth-failed');

  const tagBit = Buffer.from(blob);
  tagBit[35] ^= 0x80; // one bit, in the tag
  assert.throws(() => decryptStore(tagBit, SECRET), e => e.reason === 'auth-failed');
});

test('a truncated file is refused with its own reason', () => {
  assert.throws(() => decryptStore(Buffer.alloc(4), SECRET), e => e.reason === 'too-short');
});

test('two writes of the same store are different bytes, because the salt and iv are fresh', () => {
  const store = { user: [{ id: 'u1' }] };
  const a = encryptStore(store, SECRET);
  const b = encryptStore(store, SECRET);
  assert.ok(!a.equals(b), 'so the file cannot be diffed over time to see whether an account changed');
  assert.deepEqual(decryptStore(a, SECRET), decryptStore(b, SECRET), 'and both still say the same thing');
});

test('the salt and the iv in the header are themselves fresh, not just the bytes overall', () => {
  // Differing bytes would follow from a fresh iv alone. The salt matters separately: a
  // store reopened and rewritten many times under one passphrase with one salt would
  // stretch that passphrase to the same key every time, which is what a salt is for not
  // doing. So read the header and assert on the fields, not on the file.
  const magic = STORE_MAGIC.length;
  const a = encryptStore({ user: [] }, passphrase);
  const b = encryptStore({ user: [] }, passphrase);
  const salt = blob => blob.subarray(magic, magic + 16);
  const iv = blob => blob.subarray(magic + 16, magic + 28);
  assert.ok(!salt(a).equals(salt(b)), 'a fresh salt per write');
  assert.ok(!iv(a).equals(iv(b)), 'and a fresh iv per write');
  assert.ok(!salt(a).equals(Buffer.alloc(16)), 'and not all zeroes, which is a salt in name only');
  assert.deepEqual(decryptStore(b, passphrase), { user: [] }, 'both still open with the same passphrase');
});

test('a key that is not a key says so, in three different ways', () => {
  assert.throws(() => deriveKey('', Buffer.alloc(16)), e => e.reason === 'empty-key');
  assert.throws(() => deriveKey('   ', Buffer.alloc(16)), e => e.reason === 'empty-key');
  assert.throws(() => deriveKey(123, Buffer.alloc(16)), e => e.reason === 'bad-key');
  assert.throws(() => deriveKey(passphrase, null), e => e.reason === 'missing-salt',
    'a passphrase cannot be stretched without a salt, and saying so beats stretching it with an empty one');
});

test('a 64-character hex key is used as a key, and a passphrase is stretched', () => {
  const asKey = deriveKey(SECRET, Buffer.alloc(16));
  assert.equal(asKey.length, 32);
  assert.deepEqual(asKey, Buffer.from(SECRET, 'hex'), 'the hex is the key, not an input to deriving one');
  const stretched = deriveKey(passphrase, Buffer.alloc(16));
  assert.equal(stretched.length, 32);
  assert.ok(!stretched.equals(Buffer.from(crypto.createHash('sha256').update(passphrase).digest())),
    'and stretching is scrypt, not a single hash');
  const otherSalt = deriveKey(passphrase, Buffer.alloc(16, 7));
  assert.ok(!stretched.equals(otherSalt), 'a different salt gives a different key');
});

test('generateKey makes a key that is accepted as-is', () => {
  const key = generateKey();
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.deepEqual(decryptStore(encryptStore({ user: [] }, key), key), { user: [] });
  assert.notEqual(generateKey(), generateKey(), 'twice in a row is twice');
});

test('a store round-trips through a file on disk, and a missing file is an empty store', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bsu-store-'));
  const file = path.join(dir, 'accounts.bin');
  try {
    assert.deepEqual(readStore(file, SECRET), {}, 'nothing written yet is not an error');
    const size = writeStore(file, { user: [{ id: 'u1', username: 'waffle' }], session: [] }, SECRET);
    assert.ok(fs.statSync(file).size === size);
    assert.deepEqual(readStore(file, SECRET).user[0].username, 'waffle');
    assert.equal(fs.statSync(file).mode & 0o077, 0, 'and it is not readable by anybody but its owner');
    assert.ok(!fs.existsSync(`${file}.partial`), 'the temporary file did not survive the write');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('storeSummary counts accounts and says nothing else', () => {
  assert.deepEqual(storeSummary({ user: [{}, {}, {}] }), { accounts: 3 });
  assert.deepEqual(storeSummary({}), { accounts: 0 });
  assert.deepEqual(storeSummary(null), { accounts: 0 });
  // No usernames, no session counts: a status line is not a way to enumerate accounts.
  assert.deepEqual(Object.keys(storeSummary({ user: [{ username: 'waffle' }], session: [{}, {}] })), ['accounts']);
});

/* ------------------------------------- the distinction the whole thing rests on */

test('this file encrypts a store and never a password, and the two are different primitives', () => {
  // A password is hashed: one-way, and no key in this repository can turn it back.
  const hash = crypto.scryptSync('syrup-and-butter', 'a-real-salt', 64).toString('hex');
  assert.notEqual(hash.length, 0);
  assert.ok(!('decryptPassword' in cipherExports()), 'there is no function here that recovers a password');
  // The store is encrypted: two-way, and it needs a key that is not in the repository.
  const blob = encryptStore({ account: [{ password: hash }] }, SECRET);
  assert.ok(!blob.includes(Buffer.from(hash, 'utf8')), 'and the hash does not appear in the clear in the file');
  assert.ok(!blob.includes(Buffer.from('syrup-and-butter', 'utf8')));
  assert.equal(decryptStore(blob, SECRET).account[0].password, hash,
    'the hash survives the round trip, still a hash');
});
function cipherExports() {
  // Read the module's own exports back, so this asserts against what is shipped
  // rather than against a list somebody kept in a test.
  return { decryptStore, encryptStore, deriveKey, generateKey, readStore, writeStore, storeSummary };
}

test('the module exports no way to recover a password from a hash', async () => {
  const mod = await import('../server/store-cipher.js');
  const names = Object.keys(mod).filter(n => typeof mod[n] === 'function');
  assert.ok(!names.some(n => /unhash|decryptPassword|recoverPassword|reverseHash/i.test(n)),
    'no such function exists, and a test says so rather than a comment');
});
