import server from "../../dist/server/server.js";

/** Runs the app's own chart page route as a background function, because Netlify stops every other request after 30 seconds. */
async function readChartPage(request) {
  return server.fetch(
    new Request(new URL("/api/jobs/chart-page", request.url), {
      method: "POST",
      headers: request.headers,
      body: await request.text(),
    }),
  );
}

export default readChartPage;

export const config = { background: true };
