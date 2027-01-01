/** What was done to an upload on its way up, under the row of buttons it sits in. */
export function UploadNote({ lines }: { lines: readonly string[] }) {
  if (!lines.length) return null;
  return (
    <div role="status" className="order-last basis-full space-y-1 text-xs text-muted-foreground wrap-anywhere">
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
    </div>
  );
}
