// Browsers send Origin without a trailing slash. A trailing slash in CORS_ORIGIN must still match.
export function allowedBrowserOrigin(): string {
  const configured = process.env.CORS_ORIGIN ?? 'http://localhost:5173';
  return configured.replace(/\/+$/, '');
}
