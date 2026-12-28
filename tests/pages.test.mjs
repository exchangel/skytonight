import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { PAGES, pageOf } from '../js/pages.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('every page is in the menu and has a section', () => {
  for (const page of PAGES) {
    assert.ok(html.includes(`data-menu="${page}"`), page);
    assert.ok(html.includes(`<section id="${page}"`), page);
  }
});

test('an unknown address opens the first page', () => {
  assert.equal(pageOf('#week'), 'week');
  assert.equal(pageOf(''), 'tonight');
  assert.equal(pageOf('#nope'), 'tonight');
});

test('every file the service worker keeps for offline use exists', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const shell = sw.split('APP_SHELL = [')[1].split('];')[0];
  const files = [...shell.matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((f) => f !== './');
  assert.ok(files.length > 30);
  for (const file of files) assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);
});
