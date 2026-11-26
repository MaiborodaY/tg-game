export function rankedAuth(credential: string): { woli_ticket: string } | { init_data: string } {
  return credential.startsWith("tdw1.") ? { woli_ticket: credential } : { init_data: credential };
}
