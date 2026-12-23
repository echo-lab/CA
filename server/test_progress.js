// Run: node server/test_progress.js
const assert = require('assert');
const { bookEnds, summarizeSession } = require('./lib/progress');

const ends = { 2: { page: 16, line: 9 } };
const csv = (...rows) => ['book_id,event_type,timestamp,page_number,line_index', ...rows].join('\n') + '\n';
const start = '2,session_start,1000,,';

assert.strictEqual(summarizeSession('', ends), null);
assert.strictEqual(summarizeSession(csv(), ends), null);
// Started, then left early: session_end alone is not "finished".
assert.deepStrictEqual(
    summarizeSession(csv(start, '2,line_change,1001,1,1', '2,session_end,1002,1,1'), ends),
    { bookId: '2', startedAt: 1000, finished: false });
// Skipped to the last page without reading it.
assert.strictEqual(summarizeSession(csv(start, '2,line_change,1001,16,'), ends).finished, false);
// Right line number, wrong page.
assert.strictEqual(summarizeSession(csv(start, '2,line_change,1001,3,9'), ends).finished, false);
assert.strictEqual(summarizeSession(csv(start, '2,line_change,1001,16,9'), ends).finished, true);
// The real books must load, or nothing could ever show as finished.
assert.deepStrictEqual(Object.keys(bookEnds()), ['1', '2', '3']);

console.log('progress: ok');
