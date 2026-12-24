import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { CAMPUSES, campusGroups, searchCampuses } from '../catalog';
import { mergeCampus, normalizeCampus } from '../pref';

const ids = (q: string) => searchCampuses(q).map(c => c.id);

test('every campus has both drawings, a unique id and a focus inside the sheet', () => {
  assert.equal(new Set(CAMPUSES.map(c => c.id)).size, CAMPUSES.length);
  for (const c of CAMPUSES) {
    for (const t of ['dark', 'light']) assert.ok(existsSync(`public/campus/${c.id}-${t}.svg`), `${c.id}-${t}`);
    assert.ok(c.focusX > 0.4 && c.focusX < 0.75);
  }
});

test('search finds names, short forms, old names and places', () => {
  assert.equal(ids('iitb')[0], 'iit-bombay');
  assert.equal(ids('IIT B')[0], 'iit-bombay');
  assert.deepEqual(ids('kgp'), ['iit-kharagpur']);
  assert.deepEqual(ids('nit trichy'), ['nit-trichy']);
  assert.deepEqual(ids('Tiruchirappalli'), ['nit-trichy']);
  assert.deepEqual(ids('mumbai'), ['iit-bombay']);
  assert.deepEqual(ids('chennai'), ['iit-madras']);
  assert.deepEqual(ids('banaras'), ['iit-bhu']);
  assert.deepEqual(ids('hyderabad').sort(), ['bits-hyderabad', 'iit-hyderabad']);
  assert.deepEqual(ids('goa'), ['bits-goa']);
  assert.equal(ids('iit').length, 10);
  assert.equal(ids('  ').length, CAMPUSES.length);
  assert.deepEqual(ids('oxford'), []);
  assert.deepEqual(ids('((('), ids(''));
});

test('chips follow the catalogue', () => assert.deepEqual(campusGroups(), ['IIT', 'BITS', 'NIT']));

test('the later choice wins either way round, and "default" is a choice', () => {
  const pick = { id: 'iit-delhi', at: 10 }, off = { id: null, at: 20 };
  assert.deepEqual(mergeCampus(pick, off), off);
  assert.deepEqual(mergeCampus(off, pick), off);
  assert.deepEqual(mergeCampus(undefined, pick), pick);
  assert.equal(mergeCampus(undefined, undefined), undefined);
  assert.deepEqual(mergeCampus({ id: '"><b>', at: 99 }, pick), pick);
  assert.deepEqual(normalizeCampus({ id: 'some-future-campus', at: 5 }), { id: 'some-future-campus', at: 5 });
});
