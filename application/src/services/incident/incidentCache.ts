
import { IncidentItem } from './types';

// Export functions to update and invalidate the cache
export const updateCache = (data: IncidentItem[]) => {
  // The actual cache is now maintained in incidentFetch.ts
};

// Reset cache and request state
export const invalidateCache = () => {
  // The invalidation is handled in incidentFetch.ts implementation
};
