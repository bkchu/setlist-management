import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import { StartClient } from "@tanstack/react-start/client";
import { removeHeadWhitespace } from "@/lib/head-whitespace";

// Netlify adds a newline and a comment to the head of production pages on netlify.app; the newline fails hydration and React redraws the whole page.
removeHeadWhitespace(document.head);

startTransition(() => {
  hydrateRoot(
    document,
    <StrictMode>
      <StartClient />
    </StrictMode>,
  );
});
