/** One line of a text, or the lines of a list in it ("- …"). */
const grouped = (body: readonly string[]) =>
  body.reduce<(string | string[])[]>((parts, line) => {
    if (!line.startsWith("- ")) return [...parts, line];
    const list = parts.at(-1);
    return Array.isArray(list) ? [...parts.slice(0, -1), [...list, line.slice(2)]] : [...parts, [line.slice(2)]];
  }, []);

/** A section of a page that is mostly read (the privacy page, the licence). */
export function TextSection({ heading, body }: { heading: string; body: readonly string[] }) {
  return (
    <section className="border-t border-border pt-8">
      <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{heading}</h2>
      <div className="mt-8 max-w-prose space-y-4 text-sm leading-7 text-muted-foreground">
        {grouped(body).map((part) =>
          Array.isArray(part) ? (
            <ul key={part[0]} className="list-disc space-y-2 pl-5">
              {part.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <p key={part}>{part}</p>
          ),
        )}
      </div>
    </section>
  );
}
