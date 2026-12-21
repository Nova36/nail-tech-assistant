/**
 * Pinterest is disabled in production while the connection is restored.
 * Set PINTEREST_BOARDS_ENABLED=true to re-enable the preserved integration.
 */
export function isPinterestBoardsEnabled(
  nodeEnv = process.env.NODE_ENV,
  configuredValue = process.env.PINTEREST_BOARDS_ENABLED
): boolean {
  return nodeEnv !== 'production' || configuredValue === 'true';
}
