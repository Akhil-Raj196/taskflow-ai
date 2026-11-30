
import type { ChatConversation } from "../types/assistant";

const STORAGE_KEY = "taskflow-ai-conversations";

export function getConversations(userId: string): ChatConversation[] {
  try {
    const stored = localStorage.getItem(`${STORAGE_KEY}:${userId}`);

    if (!stored) return [];

    const parsed: unknown = JSON.parse(stored);

    return Array.isArray(parsed)
      ? parsed as ChatConversation[]
      : [];
  } catch {
    return [];
  }
}

export function saveConversations(
  conversations: ChatConversation[],
  userId: string
): void {
  localStorage.setItem(
    `${STORAGE_KEY}:${userId}`,
    JSON.stringify(conversations)
  );
}
