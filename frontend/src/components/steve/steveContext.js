import { createContext, useContext, useEffect } from 'react';

export const SteveContext = createContext(null);

/** Steve's shared state (mood, bubble, chats, panel). Null outside SteveProvider. */
export const useSteve = () => useContext(SteveContext);

const EMPTY_CHAT = { messages: [], thinking: false, error: null };
export const chatKey = (topicId) => (topicId ? `topic:${topicId}` : 'general');

/** One conversation (per topic, or the general one), shared by every chat panel showing it. */
export function useSteveChat(topicId) {
  const steve = useSteve();
  const key = chatKey(topicId);
  return {
    ...(steve?.chats[key] ?? EMPTY_CHAT),
    ask: (text) => steve?.ask(topicId, text),
  };
}

/**
 * Tells Steve which lesson is open, so the companion's chat is grounded in it.
 * Pass null (or nothing) for none. Cleared when the caller unmounts.
 */
export function useSteveTopic(topic) {
  const steve = useSteve();
  const setTopic = steve?.setTopic;
  const id = topic?.id ?? null;
  const name = topic?.name ?? null;
  useEffect(() => {
    if (!setTopic) return undefined;
    setTopic(id ? { id, name } : null);
    return () => setTopic(null);
  }, [setTopic, id, name]);
}

/**
 * While truthy (e.g. a test is running), the companion's chat stays closed and he moves calmly.
 * Pass the test kind ('evaluation' | 'topic') so Steve knows whether hints are on.
 */
export function useSteveChatLock(locked) {
  const setChatLocked = useSteve()?.setChatLocked;
  useEffect(() => {
    if (!setChatLocked) return undefined;
    setChatLocked(locked || false);
    return () => setChatLocked(false);
  }, [setChatLocked, locked]);
}
