const { parseCsv } = require('./csv');
const { loadBookData } = require('../routes/book');

// Where each book ends, in the 1-based page_number / line_index the client logs.
let ends = null;
function bookEnds() {
    if (!ends) {
        ends = {};
        for (const id of [1, 2, 3]) {
            const pages = Object.values(loadBookData(id)?.Pages || {});
            if (pages.length) ends[id] = { page: pages.length, line: pages[pages.length - 1].text.length };
        }
    }
    return ends;
}

// Reduces one session_<id>_events.csv to { bookId, startedAt, finished }, or null
// if it has no session_start row. session_end is ignored on purpose: the client
// logs it whenever the reader leaves the book, including on page 1.
function summarizeSession(csvText, endsByBook) {
    const [header = [], ...rows] = parseCsv(csvText);
    const col = (row, name) => row[header.indexOf(name)];

    const start = rows.find((r) => col(r, 'event_type') === 'session_start');
    if (!start) return null;

    const bookId = col(start, 'book_id');
    const end = endsByBook[bookId];
    const finished = Boolean(end) && rows.some((r) =>
        col(r, 'event_type') === 'line_change' &&
        Number(col(r, 'page_number')) === end.page &&
        Number(col(r, 'line_index')) >= end.line);

    return { bookId, startedAt: Number(col(start, 'timestamp')), finished };
}

module.exports = { bookEnds, summarizeSession };
