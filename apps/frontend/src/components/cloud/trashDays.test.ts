import assert from 'node:assert/strict';
import { trashDaysLeft } from './trashDays';

const now = Date.parse('2027-01-02T00:00:00Z');
assert.equal(trashDaysLeft('2027-02-01T00:00:00Z', now), 30);
assert.equal(trashDaysLeft('2027-01-02T00:00:01Z', now), 1);
assert.equal(trashDaysLeft('2027-01-01T00:00:00Z', now), 0);
assert.equal(trashDaysLeft(null, now), null);
console.log('trashDays OK');
