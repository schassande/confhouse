const SECRET_QUERY_PARAMETERS = ['key', 'token', 'password', 'secret', 'apikey', 'api_key'];

/**
 * Masks credential query parameters (`key`, `token`, ...) of a URL before logging it.
 * Billetweb and Voxxrin pass their credentials in the query string, so raw URLs must never be logged.
 * @param url URL to log.
 * @returns URL with credential values replaced by `***`, or a placeholder when the URL cannot be parsed.
 */
export function redactUrlSecrets(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return '[unparsable url]';
  }
  const query = Array.from(parsed.searchParams.entries())
    .map(([name, value]) => {
      const shown = SECRET_QUERY_PARAMETERS.includes(name.toLowerCase()) ? '***' : encodeURIComponent(value);
      return `${encodeURIComponent(name)}=${shown}`;
    })
    .join('&');
  return `${parsed.origin}${parsed.pathname}${query ? `?${query}` : ''}`;
}
