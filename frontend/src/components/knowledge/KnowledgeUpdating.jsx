import { RefreshCcw } from 'lucide-react';

/** Final pass A3: shown while the knowledge service is waking up and the page shows the last saved levels. */
export default function KnowledgeUpdating({ stale, className = '' }) {
  if (!stale) return null;
  return (
    <p className={`flex items-center gap-2 text-sm font-semibold text-text-muted ${className}`} role="status" data-testid="knowledge-updating">
      <RefreshCcw className="h-4 w-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />
      Updating... showing your last saved knowledge for now.
    </p>
  );
}
