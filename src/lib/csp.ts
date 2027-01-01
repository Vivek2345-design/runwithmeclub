/**
 * The site's Content Security Policy. Scripts run only if they are this site's own files, carry the nonce made for
 * this one response, or come from Razorpay (checkout window and payment button).
 */
export function contentSecurityPolicy(nonce: string, { dev = false } = {}): string {
  // The wildcard does not cover the bare domain, which the payment button also frames.
  const razorpay = "https://razorpay.com https://*.razorpay.com";
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${razorpay}${dev ? " 'unsafe-eval'" : ""}`, // React's development tools need eval
    "style-src 'self' 'unsafe-inline'", // inline style attributes cannot carry a nonce
    "img-src 'self' data: blob: https:", // event banners may be linked from elsewhere
    "font-src 'self' data:",
    `connect-src 'self' ${razorpay}`,
    `frame-src ${razorpay}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    // Strava: a form sent before the page's scripts have loaded is redirected there after signup.
    `form-action 'self' ${razorpay} https://www.strava.com`,
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
    "report-uri /api/csp-report",
  ].join("; ");
}
