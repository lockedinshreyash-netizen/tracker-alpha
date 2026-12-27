/* Import-free, so sign-out can wipe the chats without loading the chat. */
export const CHAT_PREFIX = 'alpha_assistant_v1:';

export const forgetAssistantOnDevice = (): void => {
  try {
    Object.keys(localStorage).filter(k => k.startsWith(CHAT_PREFIX)).forEach(k => localStorage.removeItem(k));
  } catch { /* nothing stored */ }
};
