import { Link } from 'react-router';

// The door to the three story lessons on the student dashboard. Shown only when the switch is on.
const LESSONS = [
  ['join', 'INNER and LEFT JOIN', 'Database Management Systems'],
  ['search', 'BFS and DFS', 'Introduction to Artificial Intelligence'],
  ['sort', 'Bubble sort', 'Analysis and Design of Algorithms'],
];

/** levels: where a lesson starts now (useStoryLevels), { join: { level, name } | null, … }; empty without the new evaluation test. */
export default function StoryShelf({ levels = {} }) {
  return (
    <section className="game-card p-5" aria-labelledby="story-shelf" data-testid="story-shelf">
      <h2 id="story-shelf" className="text-lg font-black text-text-main">Lessons you can play</h2>
      <p className="text-sm text-text-muted">New. You learn by doing it, in five steps. The check at the end is practice and is not saved as marks.</p>
      <ul className="mt-3 grid gap-3 sm:grid-cols-3">
        {LESSONS.map(([id, title, subject]) => (
          <li key={id}>
            <Link to={`/story/${id}`} className="block h-full rounded-2xl border-2 border-card-border bg-app-bg/60 p-4 hover:border-accent-ink">
              <span className="block font-black text-text-main">{title}</span>
              <span className="block text-sm text-text-muted">{subject}</span>
              {levels[id] && <span className="mt-1 block text-sm font-bold text-text-main">Your level: {levels[id].name}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
