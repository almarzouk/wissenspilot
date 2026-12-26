export function Prose({
  title,
  updated,
  children,
}: {
  title: string;
  updated?: string;
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto max-w-[1344px] px-5 py-12 lg:px-12 lg:py-16">
      <h1 className="display max-w-4xl hyphens-auto text-[clamp(2.25rem,1.1rem+5vw,5rem)]">{title}</h1>
      {updated && (
        <p className="mt-4 text-[15px] text-muted-foreground">Stand: {updated}</p>
      )}
      <div className="mt-10 max-w-3xl space-y-5 border-t-2 border-foreground pt-8 text-[17px] leading-relaxed [&_a]:underline [&_a]:underline-offset-4 [&_h2]:mt-10 [&_h2]:text-2xl [&_h2]:font-medium [&_h2]:tracking-[-0.03em] [&_li]:ml-5 [&_li]:list-disc [&_p]:text-foreground/90">
        {children}
      </div>
    </article>
  );
}
