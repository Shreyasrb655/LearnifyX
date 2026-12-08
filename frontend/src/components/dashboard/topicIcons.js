import { createElement } from 'react';
import {
  ArrowLeftRight, Binary, Bot, BrainCircuit, Database, Dices, Layers, Network, Route, Search, Sparkles, Terminal,
} from 'lucide-react';

// Phase 15 Part 2: one small icon per topic for the path nodes and topic rows (instead of the same
// sparkle everywhere). Keyed by topic id like topicTheme.js; other topics get the sparkle.
export const TOPIC_ICONS = {
  40: Database, // Introduction to DBMS and data models
  41: Network, // Relational model and ER modelling
  42: Terminal, // SQL and relational algebra
  43: Layers, // Normalization
  44: ArrowLeftRight, // Transactions and concurrency control
  45: Bot, // Intelligent agents
  46: Search, // Problem solving and search
  47: Route, // Informed search and heuristics
  48: Binary, // Knowledge representation and logic
  49: Dices, // Reasoning under uncertainty (Bayes)
  50: BrainCircuit, // Introduction to machine learning
};

export const topicIcon = (topicId) => TOPIC_ICONS[Number(topicId)] ?? Sparkles;

/** <TopicIcon topicId={43} className="h-5 w-5" /> */
export function TopicIcon({ topicId, ...props }) {
  return createElement(topicIcon(topicId), props);
}
