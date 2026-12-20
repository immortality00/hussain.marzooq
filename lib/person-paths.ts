// A person's public page, and the page a password-protected profile opens on once a
// visitor has unlocked it (rendered per visit, never cached: it reads the unlock cookie).
export function personPath(slug: string) {
  return `/people/${encodeURIComponent(slug)}`;
}

export function unlockedPersonPath(slug: string) {
  return `${personPath(slug)}/unlocked`;
}
