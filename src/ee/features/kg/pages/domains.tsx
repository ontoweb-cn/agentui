import { useTranslation } from 'react-i18next';

/**
 * 知识图谱域占位页（本体/构建/数据/查询/推理/算法）。
 *
 * P1 只验证路由与页签；P2 按域接入 ONTOWEB API 后逐个替换。
 */
function DomainPlaceholder({
  titleKey,
  testId,
}: {
  titleKey: string;
  testId: string;
}) {
  const { t } = useTranslation();

  return (
    <section
      className="rounded-lg border border-border bg-card p-6"
      data-testid={testId}
    >
      <h2 className="text-sm font-medium text-foreground">{t(titleKey)}</h2>
      <p className="mt-2 text-sm text-muted-foreground">
        {t('kg.placeholder.coming')}
      </p>
    </section>
  );
}

export const OntologyPage = () => (
  <DomainPlaceholder titleKey="kg.tabs.ontology" testId="kg-ontology" />
);

export const BuildPage = () => (
  <DomainPlaceholder titleKey="kg.tabs.build" testId="kg-build" />
);

export const DataPage = () => (
  <DomainPlaceholder titleKey="kg.tabs.data" testId="kg-data" />
);

export const QueryPage = () => (
  <DomainPlaceholder titleKey="kg.tabs.query" testId="kg-query" />
);

export const ReasoningPage = () => (
  <DomainPlaceholder titleKey="kg.tabs.reasoning" testId="kg-reasoning" />
);

export const AlgorithmPage = () => (
  <DomainPlaceholder titleKey="kg.tabs.algorithm" testId="kg-algorithm" />
);
