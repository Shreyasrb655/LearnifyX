import { Suspense } from 'react';
import { WidgetBoundary } from './WidgetFrame';
import { lessonWidgetsById, REGISTRY } from './widgetRegistry';

/** Widgets by id, for lesson flow steps ({ type: 'widget', widget: 'SqlExplorer' }). */
export { lessonWidgetsById };

/** The interactive widget for a lesson, if it has one. */
export default function LessonWidget({ subject, topic }) {
  const Widget = REGISTRY[`${subject}::${topic.name}`];
  if (!Widget) return null;
  return (
    <WidgetBoundary>
      <Suspense fallback={<div className="h-64 bg-card-bg rounded-2xl animate-pulse" />}>
        <Widget topicId={topic.id} />
      </Suspense>
    </WidgetBoundary>
  );
}
