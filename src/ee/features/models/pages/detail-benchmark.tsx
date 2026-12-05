import { ModelsResourceDetailPage } from './resource-detail';

export function ModelsBenchmarkDetailPage() {
  return (
    <ModelsResourceDetailPage
      resource="benchmark"
      endpoint="/v2/benchmarks"
      titleKey="models.benchmark.detailTitle"
    />
  );
}
