import { createCsrfMiddleware, createStart } from "@tanstack/react-start";
import { serverFnErrorAdapter } from "@/lib/server-fn-error";

// Start installs this by default only while no start file exists, so it has to be listed here.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// Pages are browser-only (session read in the browser, pdf.js), so the server renders the root shell for every URL.
const startInstance = createStart(() => ({
  defaultSsr: false,
  requestMiddleware: [csrfMiddleware],
  serializationAdapters: [serverFnErrorAdapter],
}));

export { startInstance };
