'use strict';
// Keeps the last copy of every different line of a text file.
//
// The lines are read from the end of the file, so the first copy met is the one to keep. The kept
// lines are written into the same buffer, also from the end, a few bytes behind the reading.
const fs = require('fs');

// Lines of up to seven bytes are kept in a table by their bytes: two words of four, with the line
// end before the line as a mark for its length. Longer lines have an entry of a hash and a place in
// the output, and are compared there byte for byte.
function run(view, e, p, stop, small, smallShift, large, largeShift, state, idle) {
  let short = 0;
  let long = 0;
  while (e > stop) {
    if (idle > 0) {
      idle--;
      continue;
    }
    // e is the line end behind this line, p the one behind its copy.
    let a = view.getInt32(e - 4, true);
    let b = view.getInt32(e - 8, true);
    view.setInt32(p - 4, a, true);
    view.setInt32(p - 8, b, true);
    // The highest bit of each byte that is a line end.
    let x = a ^ 0x0a0a0a0a;
    const n = Math.clz32(~(((x & 0x7f7f7f7f) + 0x7f7f7f7f) | x | 0x7f7f7f7f)) >> 3;
    x = b ^ 0x0a0a0a0a;
    const m = Math.clz32(~(((x & 0x7f7f7f7f) + 0x7f7f7f7f) | x | 0x7f7f7f7f)) >> 3;
    if (n + m < 8) {
      const four = n >> 2; // 1 if the line has four bytes or more
      const size = n + (m & -four) + 1;
      // Clear what stands before the line end in front of the line.
      let cut = 12 - 4 * n & ~(four * 15) & 15;
      a = (a >>> cut >>> cut) << cut << cut;
      cut = 16 - 4 * (m + 1) * four;
      b = (b >>> cut >>> cut) << cut << cut;
      let h = Math.imul(a ^ Math.imul(b, 0x2c1b3c6d), 0x297a2d39);
      h = Math.imul(h ^ h >>> 15, 0x5bd1e995);
      let i = h >>> smallShift << 1;
      let u = small[i];
      let d = u ^ a | small[i + 1] ^ b;
      while (((d | -d) & (u | -u)) < 0) {
        i = i + 2 & small.length - 1;
        u = small[i];
        d = u ^ a | small[i + 1] ^ b;
      }
      small[i] = a;
      small[i + 1] = b;
      const fresh = ~((u | -u) >> 31); // -1 if the place was empty
      short -= fresh;
      p -= size & fresh;
      e -= size;
    } else {
      let h = Math.imul(a ^ Math.imul(b, 0x2c1b3c6d), 0x297a2d39);
      let q = 12;
      let t = 0;
      for (;;) {
        a = view.getInt32(e - q, true);
        view.setInt32(p - q, a, true);
        x = a ^ 0x0a0a0a0a;
        t = ~(((x & 0x7f7f7f7f) + 0x7f7f7f7f) | x | 0x7f7f7f7f);
        if (t !== 0) break;
        h = Math.imul((h ^ h >>> 15) + a, 0x5bd1e995);
        q += 4;
      }
      const k = Math.clz32(t) >> 3;
      const size = q - 3 + k;
      h = Math.imul((h ^ h >>> 15) + (a >> 24 - 8 * k), 0x5bd1e995);
      h = Math.imul(h ^ h >>> 13, 0x297a2d39);
      let i = h >>> largeShift << 1;
      for (;;) {
        const place = large[i + 1];
        const none = place - 1 >> 31; // -1 if the entry is empty
        if ((large[i] ^ h) === 0 || none !== 0) {
          // A new line is compared with itself.
          const other = place + (p & none);
          let r = 4;
          while (r < size && view.getInt32(other - r, true) === view.getInt32(p - r, true)) r += 4;
          if (r >= size && view.getInt32(other - size, true) === view.getInt32(p - size, true)) {
            large[i] = h;
            large[i + 1] = other;
            long -= none;
            p -= size & none;
            break;
          }
        }
        i = i + 2 & large.length - 1;
      }
      e -= size;
    }
  }
  state[0] = e;
  state[1] = p;
  state[2] += short;
  state[3] += long;
}

const input = process.env.MAKEFUN_INPUT_DIR || '/input';
const output = process.env.MAKEFUN_OUTPUT_DIR || '/output';
const name = fs.readdirSync(input).find((entry) => entry.endsWith('.in'));
const file = fs.openSync(input + '/' + name, 'r');
const length = fs.fstatSync(file).size | 0; // a small integer, not a double: see run()

const FRONT = 16; // bytes before the text: a line end, and room to read words
const BEHIND = 32; // bytes behind it: the output stays this far behind the reading
const bytes = new Uint8Array(FRONT + length + BEHIND);
const view = new DataView(bytes.buffer);
for (let got = 0; got < length;) got += fs.readSync(file, bytes, FRONT + got, length - got, null);
bytes[FRONT - 1] = 10;

// The number of lines, guessed from the last few of them: a small table is faster than a large one.
function guess() {
  const from = Math.max(FRONT, FRONT + length - 4096);
  let ends = 0;
  for (let k = from; k < FRONT + length; k++) if (bytes[k] === 10) ends++;
  return ends / (FRONT + length - from) * length;
}

// An entry of a table is two words, the second of which (the first, in the table of short lines) is
// never 0. A wrong guess only costs time: between two parts of the file a table that could fill up
// is replaced by one of twice the size.
let smallBits = 4;
let largeBits = 4;
const lines = guess();
while (smallBits < 20 && 1.3 * (1 << smallBits) < lines) smallBits++;
while (largeBits < 18 && 1.4 * (1 << largeBits) < lines) largeBits++;
let small = new Int32Array(2 << smallBits);
let large = new Int32Array(2 << largeBits);
const state = new Int32Array(4);

function grown(old, bits, short) {
  const next = new Int32Array(2 << bits);
  for (let k = 0; k < old.length; k += 2) {
    const a = old[k];
    const b = old[k + 1];
    if ((short ? a : b) === 0) continue;
    let h = a;
    if (short) {
      h = Math.imul(a ^ Math.imul(b, 0x2c1b3c6d), 0x297a2d39);
      h = Math.imul(h ^ h >>> 15, 0x5bd1e995);
    }
    let i = h >>> 32 - bits << 1;
    while (next[short ? i : i + 1] !== 0) i = i + 2 & next.length - 1;
    next[i] = a;
    next[i + 1] = b;
  }
  return next;
}

// Until V8 has compiled run(), a line costs many times what it costs later. So a few made-up lines
// first take every way through the loop, turns that do nothing bring it to the point of compiling,
// and the main thread sleeps while the compiler works. This changes the time, never the answer.
const LINES = 'k\nab\nxyz\nfour\nab\nseven77\nsixsix\nk\n8letters\nnine char\nfour\nten chars.\n' +
  'eleven char\n8letters\ntwelve chars\nab\na line of some twenty\nnine char\nxyz\nk\n' +
  'a line of some twenty\nanother one, longer than that\n\u00e9\u4e0a\nfive5\n\u{1f600}\u4e0a\n';
const TURNS = 400;

function idleTime(area, a, b, turns) {
  const from = process.hrtime();
  run(area, 17, 40, 16, a, 28, b, 28, state, turns);
  const [seconds, rest] = process.hrtime(from);
  return seconds * 1e9 + rest;
}

function warmUp() {
  const text = Buffer.from(LINES);
  const area = new DataView(new ArrayBuffer(text.length + 64));
  const all = new Uint8Array(area.buffer);
  for (let k = 0; k < 6; k++) {
    // Small tables, so that lines meet lines of other places.
    all[15] = 10;
    all.set(text, 16);
    all[text.length + 46] = 10;
    run(area, text.length + 15, text.length + 46, 15, new Int32Array(32), 28, new Int32Array(32), 28, state, 0);
  }
  const a = new Int32Array(32);
  const b = new Int32Array(32);
  let slow = 1e9;
  for (let k = 0; k < 40; k++) {
    const time = idleTime(area, a, b, TURNS);
    // The call that hands the loop to the compiler takes much longer than the others.
    if (k > 3 && time > 12 * slow) break;
    slow = Math.min(slow, time);
  }
  const nap = new Int32Array(new SharedArrayBuffer(4));
  for (let k = 0; k < 60; k++) {
    Atomics.wait(nap, 0, 0, k === 0 ? 1.5 : 0.2);
    if (idleTime(area, a, b, 2 * TURNS) < slow) break;
  }
  state.fill(0);
}
let e = FRONT + length - 1;
let p = e + BEHIND - 1;
bytes[p] = 10;
const end = p + 1;
if (bytes.indexOf(10, FRONT) === e) { // a single line is its own answer
  bytes.copyWithin(end - length, FRONT, FRONT + length);
  e = FRONT - 1;
  p = end - length - 1;
} else if (length > 65536) {
  warmUp();
}
const CHUNK = 65536;
while (e >= FRONT) {
  const stop = Math.max(FRONT - 1, e - CHUNK);
  // A short line takes two bytes or more, a long one nine; one line may reach past the stop.
  while ((state[2] + (e - stop) / 2 + 1) * 1.2 > 1 << smallBits) small = grown(small, ++smallBits, true);
  while ((state[3] + (e - stop) / 9 + 2) * 1.2 > 1 << largeBits) large = grown(large, ++largeBits, false);
  run(view, e, p, stop, small, 32 - smallBits, large, 32 - largeBits, state, 0);
  e = state[0];
  p = state[1];
}

const to = fs.openSync(output + '/' + name.slice(0, -3) + '.out', 'w');
for (let done = p + 1; done < end;) done += fs.writeSync(to, bytes, done, end - done);
process.reallyExit(0); // nothing is left to do or to clean up
