// Edge routing for `npm run render`. Values match ROUTE_MODES in src/app/utils/routeEdge.ts.
export const ROUTES = ['smart', 'orthogonal', 'curved'];

/** The `&route=` part of the page hash: '' with no --route flag, null when its value is not a known mode. */
export function routeHash(args) {
  const i = args.indexOf('--route');
  if (i < 0) return '';
  return ROUTES.includes(args[i + 1]) ? `&route=${args[i + 1]}` : null;
}
