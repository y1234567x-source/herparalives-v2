export function fragmentPilotEnabled() {
  // The pilot reads synced history, not a production award ledger.
  return process.env.FRAGMENT_REDEMPTION_ENABLED === "true" && process.env.VERCEL_ENV !== "production";
}
