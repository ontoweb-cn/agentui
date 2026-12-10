import { useIsMobile } from '@/components/hooks/use-mobile';
import { useFetchKnowledgeBaseConfiguration } from '@/hooks/use-knowledge-request';
import { cn } from '@/lib/utils';
import { KnowledgeBaseProvider } from '@/pages/dataset/contexts/knowledge-base-context';

import { Outlet } from 'react-router';
import { SideBar } from './sidebar';

export default function DatasetWrapper() {
  const { data, loading } = useFetchKnowledgeBaseConfiguration();
  // 256px 侧栏只在 768px 及以上出现;更窄时 SideBar 自己渲染名称行与页签条
  const isMobile = useIsMobile();

  return (
    <KnowledgeBaseProvider knowledgeBase={data} loading={loading}>
      <article
        className={cn(
          'pt-3 size-full',
          isMobile ? 'flex flex-col' : 'grid grid-cols-[auto_1fr] grid-rows-1',
        )}
      >
        <SideBar dataset={data} />

        <Outlet />
      </article>
    </KnowledgeBaseProvider>
  );
}
