/**
 * Triggers one scheduled synchronization (POST /api/sync) on a running
 * instance. For an external scheduler (cron), or to try the endpoint locally:
 *   FEMICID_SYNC_URL=http://localhost:3000/api/sync npm run sync
 * Reads FEMICID_SYNC_SECRET from the environment (or .env.local). Runs only
 * when "Sincronizare programată" is enabled in /admin/sincronizare.
 */
const secret = process.env.FEMICID_SYNC_SECRET?.trim();
if (!secret || secret.length < 32) {
  console.error("FEMICID_SYNC_SECRET is not set (at least 32 characters).");
  process.exit(1);
}
const url = process.env.FEMICID_SYNC_URL?.trim() || "http://localhost:3000/api/sync";
const response = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${secret}` } });
const body = await response.text();
console.log(response.status, body);
process.exit(response.ok ? 0 : 1);
export {};
