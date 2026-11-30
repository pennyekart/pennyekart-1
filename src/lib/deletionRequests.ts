export type DeletionRequestMobile = { mobile: string };

export const normalizeDeletionMobile = (value: string) => value.replace(/\D/g, "").slice(-10);

export function markDeletionRequestMatches<T extends DeletionRequestMobile>(
  requests: T[],
  registeredMobiles: Array<{ mobile: string }>,
): Array<T & { registered: boolean }> {
  const registered = new Set(registeredMobiles.map(({ mobile }) => normalizeDeletionMobile(mobile)));
  return requests.map((request) => ({
    ...request,
    registered: registered.has(normalizeDeletionMobile(request.mobile)),
  }));
}