import { ModelsResourceDetailPage } from './resource-detail';

export function ModelsKvCacheDetailPage() {
  return (
    <ModelsResourceDetailPage
      resource="kvCache"
      endpoint="/v2/cache-services"
      titleKey="models.kvCache.detailTitle"
    />
  );
}
