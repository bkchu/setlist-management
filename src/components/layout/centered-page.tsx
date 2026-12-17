import type { ReactNode } from "react";
import { SundaySetlistLogo } from "@/components/SundaySetlistLogo";

/** The frame for a page shown outside the app shell: the mark, one heading, one line and the page's single action. */
function CenteredPage({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: ReactNode;
}) {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-base px-4 py-12">
      <div className="flex w-full max-w-sm flex-col gap-8">
        <div className="flex flex-col items-center gap-3 text-center">
          <SundaySetlistLogo size={40} />
          <div>
            <h1 className="text-headline text-fg">{title}</h1>
            {description ? <p className="mt-1 text-body text-fg-muted">{description}</p> : null}
          </div>
        </div>
        {children}
      </div>
    </main>
  );
}

export { CenteredPage };
