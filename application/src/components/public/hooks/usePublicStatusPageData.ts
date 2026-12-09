import { useState, useEffect } from 'react';
import { OperationalPageRecord } from '@/types/operational.types';
import { StatusPageComponentRecord } from '@/types/statusPageComponents.types';
import { Service, UptimeData } from '@/types/service.types';
import { getCurrentEndpoint } from '@/lib/pocketbase';

interface PublicStatusPayload {
  page: OperationalPageRecord;
  components: StatusPageComponentRecord[];
  services: Service[];
  uptime_data: Record<string, UptimeData[]>;
}

export const usePublicStatusPageData = (slug: string | undefined) => {
  const [page, setPage] = useState<OperationalPageRecord | null>(null);
  const [components, setComponents] = useState<StatusPageComponentRecord[]>([]);
  const [services, setServices] = useState<Service[]>([]);
  const [uptimeData, setUptimeData] = useState<Record<string, UptimeData[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchPublicPage = async () => {
      if (!slug) {
        setError('No status page slug provided');
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        setError(null);

        const endpoint = getCurrentEndpoint();
        const base = endpoint === '/' ? '' : endpoint.replace(/\/$/, '');
        const resp = await fetch(`${base}/api/cejjas/public-status/${encodeURIComponent(slug)}`);
        if (!resp.ok) {
          setError('Status page not found or not public');
          setLoading(false);
          return;
        }

        const data = (await resp.json()) as PublicStatusPayload;
        if (!data?.page) {
          setError('Status page not found or not public');
          setLoading(false);
          return;
        }

        setPage(data.page);
        setComponents(Array.isArray(data.components) ? data.components : []);
        setServices(Array.isArray(data.services) ? data.services : []);
        setUptimeData(data.uptime_data || {});
      } catch (err) {
        setError(`Failed to load status page: ${err}`);
      } finally {
        setLoading(false);
      }
    };

    fetchPublicPage();
  }, [slug]);

  return {
    page,
    components,
    services,
    uptimeData,
    loading,
    error,
  };
};
