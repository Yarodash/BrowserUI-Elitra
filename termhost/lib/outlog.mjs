// The raw output of one terminal as a bounded log with cursors, for clients that poll (panel.fetch long-poll) or reconnect.
// A cursor is the count of UTF-16 units the terminal has written since it started: it only grows. The log keeps the newest
// `limit` units in whole chunks; a cursor older than what is kept cannot be continued from, and the reader then gets the screen
// snapshot instead (Session.read: reset).

export class OutputLog {
  /** @param {number} limit the most UTF-16 units kept (whole chunks: the newest chunk is always kept, however big) */
  constructor(limit = 2_000_000) {
    this.limit = limit;
    this.chunks = []; // [{ start, data }]
    this.start = 0; // cursor of the oldest kept unit
    this.end = 0; // cursor after the newest unit
    this.size = 0; // units kept
  }

  /** Appends a chunk and returns the cursor after it. */
  append(data) {
    if (!data) return this.end;
    this.chunks.push({ start: this.end, data });
    this.end += data.length;
    this.size += data.length;
    while (this.size > this.limit && this.chunks.length > 1) {
      const old = this.chunks.shift();
      this.size -= old.data.length;
      this.start = this.chunks[0].start;
    }
    return this.end;
  }

  /** True when the units from `cursor` on are all kept (a cursor in the future counts as kept: nothing to send yet). */
  has(cursor) {
    return cursor >= this.start;
  }

  /**
   * The output from `cursor` up to about `max` units: { data, cursor } (cursor = where the next read starts). It ends on a chunk end
   * (so it never splits a surrogate pair) but always takes at least the first chunk it touches. `null` when `cursor` is older than
   * what is kept. A cursor past the end reads nothing.
   */
  read(cursor, max = 1_000_000) {
    if (!this.has(cursor)) return null;
    if (cursor >= this.end) return { data: '', cursor: this.end };
    let i = this.chunks.length - 1;
    while (i > 0 && this.chunks[i].start > cursor) i--; // newest-first: a live reader is near the end
    const parts = [];
    let n = 0;
    let at = cursor;
    for (; i < this.chunks.length; i++) {
      const c = this.chunks[i];
      const piece = at > c.start ? c.data.slice(at - c.start) : c.data;
      if (parts.length > 0 && n + piece.length > max) break;
      parts.push(piece);
      n += piece.length;
      at = c.start + c.data.length;
    }
    return { data: parts.join(''), cursor: at };
  }
}
