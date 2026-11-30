const endpoint = "https://dairybuy.com/api/cron/subscription-deliveries";
const secret = process.env.CRON_SECRET;

if (!secret) {
  console.error("CRON_SECRET is missing; refusing to call the scheduler.");
  process.exit(1);
}

try {
  const response = await fetch(endpoint, {
    method: "GET",
    headers: { Authorization: `Bearer ${secret}`, Accept: "application/json" },
    signal: AbortSignal.timeout(120_000),
  });
  const body = await response.text();
  console.log(`Subscription delivery scheduler: HTTP ${response.status}`);
  console.log(body);
  if (!response.ok) process.exit(1);
} catch (error) {
  console.error("Subscription delivery scheduler request failed:", error);
  process.exit(1);
}
