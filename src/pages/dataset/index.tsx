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

        {/* 手机上内容区拿剩余高度、自己滚动，名称行与页签条留在上方（与 HubLayout 同口径）；
            桌面用 contents，不产生盒子，子页仍是网格项 */}
        <div
          className={
            isMobile
              ? 'flex-1 min-h-0 overflow-y-auto overflow-x-hidden'
              : 'contents'
          }
        >
          <Outlet />
        </div>
      </article>
    </KnowledgeBaseProvider>
  );
}
