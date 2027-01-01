/** Files by what is said of them: the ones with the same reason are named together. */
export function namesByReason(files: readonly { name: string; reason: string }[]): [reason: string, names: string[]][] {
  const names = new Map<string, string[]>();
  for (const { name, reason } of files) names.set(reason, [...(names.get(reason) ?? []), name]);
  return [...names];
}

/** Files that went up without his details brought up to date in them, and why. */
export const leftAsItIs = (names: readonly string[], reason: string) =>
  `${names.map((name) => `“${name}”`).join(", ")} left as ${names.length === 1 ? "it is" : "they are"}: ${reason}.`;
