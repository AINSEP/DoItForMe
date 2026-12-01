// These domains publish results or offers from multiple outside sources.
const aggregators = [
  'indeed.com', 'glassdoor.com', 'linkedin.com', 'ziprecruiter.com',
  'simplyhired.com', 'jooble.org', 'careerjet.com', 'jobrapido.com', 'talent.com',
  'pricegrabber.com', 'pricerunner.com', 'idealo.com', 'shopzilla.com', 'slickdeals.net', 'price.com',
];
const tracking = /^(?:utm_[a-z_]+|gclid|dclid|fbclid|msclkid)$/iu;
const expiredListing = /\b(?:this (?:job|listing|posting|offer|deal|coupon|sale) (?:has expired|has ended|is closed|is no longer available)|(?:applications|the application period) (?:have|has) closed)\b/iu;

export function searchSource({ url, snippet, observedAt }) {
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (tracking.test(key)) url.searchParams.delete(key);
  }
  const canonicalUrl = url.href;
  const aggregator = aggregators.some((domain) => url.hostname === domain || url.hostname.endsWith(`.${domain}`));
  return {
    canonicalUrl,
    observedAt,
    sourceKind: aggregator ? 'aggregator' : 'unclassified',
    expiryStatus: expiredListing.test(snippet) ? 'expired-in-snippet' : 'unknown',
  };
}
