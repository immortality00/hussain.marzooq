// What a sign-in tells the admin's other devices: one that waits for approval, and one that was stopped. Either way the
// password was right, so someone has it.

/** The push for a sign-in waiting to be approved on another device. */
export const signInAsked = (device: string) => ({
  title: "Is this you signing in?",
  body: `${device} has your password and waits for your approval. Not you? Reject it and change your password.`,
});

/** A sign-in stopped at the second step: in the push, the email and the kept alert. */
export function signInBlocked(device: string, reason: "rejected" | "wrong-number") {
  const how = reason === "wrong-number" ? "the wrong number was picked" : "you rejected it";
  return { title: "Sign-in blocked", body: `${device} had your password, but ${how}. Not you? Change your password now.` };
}
