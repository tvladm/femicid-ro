// Standalone fictional news site for the admin end-to-end tests.
import { startNewsServer } from "./news-site.ts";

const port = Number(process.env.FIXTURE_NEWS_PORT ?? 4510);
const server = await startNewsServer(port);
console.log(`Fictional news site on http://127.0.0.1:${server.port}`);
