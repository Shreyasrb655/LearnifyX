// "Can every step still be finished, whatever the student presses first?" for all lessons: see the file below.
// A file of its own, so a process of its own: it computes for some seconds without a pause, and in lessons.test.mjs the API would close
// the waiting connection meanwhile and the next request there would fail.
import '../../frontend/src/components/scene/approach/reachable.test.mjs';
