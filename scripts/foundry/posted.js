// The chat card a use posts. The system, or a module around it, can be done with a use before its card is in the chat:
// PF2e Toolbelt's Actionable doesn't wait for the spell it casts.
const PATIENCE = 3000;

/** Runs `use` until the message that passes `test` is in the chat too: { result, message }. No message when none comes. */
export async function untilPosted(use, test) {
  let hook, timer;
  const posted = new Promise((resolve) => {
    hook = Hooks.on("createChatMessage", (message) => { if (test(message)) resolve(message); });
  });
  try {
    const result = await use();
    const message = await Promise.race([posted, new Promise((resolve) => { timer = setTimeout(resolve, PATIENCE, null); })]);
    return { result, message };
  } finally {
    clearTimeout(timer);
    Hooks.off("createChatMessage", hook);
  }
}
