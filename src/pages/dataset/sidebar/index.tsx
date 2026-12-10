import { isEmpty } from 'lodash';

import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import {
  LucideFolderOpen,
  LucideHistory,
  LucideLogs,
  LucideSettings,
  LucideTextSearch,
} from 'lucide-react';

import { useIsMobile } from '@/components/hooks/use-mobile';
import { IconFontFill } from '@/components/icon-font';
import { IntellectAvatar } from '@/components/intellect-avatar';
import { Button } from '@/components/ui/button';
import { useSecondPathName } from '@/hooks/route-hook';
import { useFetchKnowledgeGraph } from '@/hooks/use-knowledge-request';
import { NavTabStrip } from '@/layouts/components/mobile-nav';
import type { NavEntry } from '@/layouts/components/nav-entry';
import { cn, formatBytes } from '@/lib/utils';
import { Routes } from '@/routes';
import { formatPureDate } from '@/utils/date';

import { IDataset } from '@/interfaces/database/dataset';
import { useParams } from 'react-router';

type PropType = {
  refreshCount?: number;
  dataset: IDataset;
};

export function SideBar({ dataset: data }: PropType) {
  const pathName = useSecondPathName();
  const { id } = useParams();
  const { data: routerData } = useFetchKnowledgeGraph();
  const { t } = useTranslation();
  // 侧栏只在 768px 及以上出现;更窄时是「头像 + 名称」行与页签条
  const isMobile = useIsMobile();
  const linkOf = (key: string) => `${Routes.DatasetBase}${key}/${id}`;

  const items = useMemo(() => {
    const list = [
      {
        icon: <LucideFolderOpen className="size-[1em]" />,
        label: t(`knowledgeDetails.subbarFiles`),
        key: Routes.Files,
      },
      {
        icon: <LucideTextSearch className="size-[1em]" />,
        label: t(`knowledgeDetails.testing`),
        key: Routes.DatasetTesting,
      },
      {
        icon: <LucideLogs className="size-[1em]" />,
        label: t(`knowledgeDetails.overview`),
        key: Routes.DataSetOverview,
      },
      {
        icon: <LucideSettings className="size-[1em]" />,
        label: t(`knowledgeDetails.configuration`),
        key: Routes.DataSetSetting,
      },
      {
        // #50/#52 历史版本（tgc-aihub-backend 单源）
        icon: <LucideHistory className="size-[1em]" />,
        label: t(`knowledgeDetails.versions`),
        key: Routes.DatasetVersions,
      },
    ];

    if (!isEmpty(routerData?.graph)) {
      list.push({
        icon: <IconFontFill name="knowledgegraph" className="size-[1em]" />,
        label: t(`knowledgeDetails.knowledgeGraph`),
        key: Routes.KnowledgeGraph,
      });
    }

    return list;
  }, [t, routerData]);

  if (isMobile) {
    const entries: NavEntry[] = items.map(({ key, label, icon }) => ({
      key,
      label,
      icon,
      to: linkOf(key),
    }));

    return (
      <div data-testid="dataset-mobile-nav" className="shrink-0">
        <div className="flex items-center gap-2 px-3 pb-2">
          <IntellectAvatar
            avatar={data.avatar}
            name={data.name}
            className="size-8"
          />
          <h3 className="min-w-0 truncate text-base font-semibold text-text-primary">
            {data.name}
          </h3>
        </div>
        <NavTabStrip
          testIdPrefix="dataset"
          entries={entries}
          activeKey={'/' + pathName}
        />
      </div>
    );
  }

  return (
    <aside className="flex flex-col w-64 relative">
      <header
        className="px-5 pb-4 grid grid-cols-[auto_1fr] grid-rows-[auto_auto] gap-x-3"
        style={{
          gridTemplateAreas: '"avatar title" "avatar stats"',
        }}
      >
        <IntellectAvatar
          avatar={data.avatar}
          name={data.name}
          className="size-16"
          style={{ gridArea: 'avatar' }}
        />

        <h3
          className="text-lg font-semibold line-clamp-1 text-text-primary text-ellipsis overflow-hidden"
          style={{ gridArea: 'title' }}
        >
          {data.name}
        </h3>

        <div
          className="self-end text-text-secondary text-xs overflow-hidden"
          style={{ gridArea: 'stats' }}
        >
          <div className="flex justify-between">
            <span>
              {data.document_count} {t('knowledgeDetails.files')}
            </span>
            <span>{data.size ? formatBytes(data.size) : ''}</span>
          </div>

          <div className="mt-0.5">
            {t('knowledgeDetails.created')} {formatPureDate(data.create_time)}
          </div>
        </div>
      </header>

      <nav className="px-5 pt-1 pb-5 overflow-y-auto">
        <ul className="space-y-5">
          {items.map((item) => {
            const active = '/' + pathName === item.key;

            return (
              <li key={item.key}>
                <Button
                  asLink
                  block
                  variant="ghost"
                  className={cn(
                    'justify-start gap-2.5 px-3 relative h-10 text-base',
                    active && 'bg-bg-card text-text-primary',
                  )}
                  to={linkOf(item.key)}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      </nav>
    </aside>
  );
}
