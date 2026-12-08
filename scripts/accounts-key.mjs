#!/usr/bin/env node
// Prints a key for the account store. Nothing is written and nothing is uploaded:
// this generates 32 random bytes and hands them to whoever is deploying, who then puts
// them in the environment. A key that this repository has ever seen is not a secret.
import { generateKey } from '../server/store-cipher.js';

const key = generateKey();
console.log(key);
console.error('\nPut that in the environment of wherever the server runs:');
console.error('  BSU_ACCOUNTS_KEY=' + key);
console.error('and also set BSU_AUTH_SECRET to a second, different key:');
console.error('  BSU_AUTH_SECRET=' + generateKey());
console.error('\nLosing the first one makes every stored account unreadable. Losing the second\nsigns everybody out. Neither is recoverable from this repository, because neither\nwas ever in it.');
