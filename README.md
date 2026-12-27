# last-line-walker

[![make.fun · u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/ST221/last-line-walker/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133/ST221/last-line-walker/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-last-line-deduper-fastest-node-36dbe133)

Keeps one copy of every different line of a text file, the last one, in order, with Node.js 22. Lines are
compared by all their bytes.

It reads the one file `/input/<id>.in` and writes `/output/<id>.out`:

    node main.ts

## How it works

- **From the end.** The file is walked backwards, so the first copy met is the one to keep. The kept lines are
  written into the same buffer, also backwards, a few bytes behind the reading.
- **Four bytes at a time.** Two words are read before each line end, and the line end in front of the line is
  found in them with arithmetic, not byte by byte.
- **Short lines without a branch.** A line of up to seven bytes is its own key in the table: two words, with
  the line end before it as the mark of its length. New or seen, the same steps are done; only the place of the
  next line written differs. So the processor has nothing to guess there.
- **Longer lines** have a hash and a place in a second table, and are compared with the kept copy byte for byte.
  A hash alone never decides.
- **Tables fit the file.** Their size is guessed from the last lines and doubles when the guess was too low.
- **Warm-up.** For files over 64 KB the loop first runs over a few made-up lines and some empty turns, until V8
  has compiled it. This changes the time, never the answer.
- The program leaves with `process.reallyExit(0)` once the answer is written.

The task promises that no line is empty and that no file holds a NUL byte; the program relies on both.

## Checked

Against a Map of whole lines on some hundred thousand random texts with short reads and writes, also with the hash cut to a
few bits and tiny tables that have to grow; on files of the task's largest sizes; and on the public examples in
the contest's image.
