// Loaded into every test process (--import in tests/run.mjs). A test file reports its results through a
// pipe, and --test-force-exit ends the process without waiting for that pipe. On Linux the pipe does not
// block, so when its buffer is full the last results of a large file are lost (GitHub runs 15 and 17:
// tests/unit/existing.test.mjs). A blocking pipe, which Node already uses on Windows, loses nothing.
process.stdout._handle?.setBlocking?.(true);
