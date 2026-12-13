import { createStart } from "@tanstack/react-start";

// Pages are browser-only (Supabase session, pdf.js), so the server renders the root shell for every URL.
const startInstance = createStart(() => ({ defaultSsr: false }));

export { startInstance };
