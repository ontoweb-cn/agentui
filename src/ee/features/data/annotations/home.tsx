/**
 * 标注中心首页：数据标注、多人标注、图谱语料标注三条轨道 + 最近任务。
 *
 * - 数据标注：进入 /aihub/dev/annotations/data
 * - 多人标注：进入 /aihub/dev/annotations/multi
 * - 图谱语料标注（未接入）：静态「即将上线」徽章
 * - 多模态标注：部署配置 LabelStudio 后由后续版本加入，本期不渲染
 *
 * LEGACY(v0.8)：只被 tgc-aihub 门户旧入口 `/aihub/dev/annotations` 与
 * 独立 MPA 使用，data 模块（/data/annotations）不引用；随 PR D 删除。
 */
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';

import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';

import { listAnnotationTasks, type AnnotationTask } from './api';

interface Props {
  /** 测试注入口（默认走真实 API）。 */
  loader?: () => Promise<AnnotationTask[]>;
}

export default function AnnotationCenterHome({ loader }: Props) {
  const { t } = useTranslation();
  const [recent, setRecent] = useState<AnnotationTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = loader ? { items: await loader() } : await listAnnotationTasks({ limit: 5 });
      setRecent(res.items ?? []);
    } catch (e) {
      setError((e as Error).message || String(e));
    } finally {
      setLoading(false);
    }
  }, [loader]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="flex flex-col gap-6 p-4 md:p-6" data-testid="annotation-center-home">
      <header className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">{t('tgcAihub.annotations.title')}</h2>
        <p className="text-sm text-text-secondary">{t('tgcAihub.annotations.subtitle')}</p>
      </header>

      <div className="grid gap-4 md:grid-cols-3">
        <Link
          to="data"
          className={cn(
            'rounded-lg border border-border-button p-4 transition-colors',
            'hover:border-accent-primary/60 hover:bg-bg-secondary',
          )}
          data-testid="annotation-track-data"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-medium">{t('tgcAihub.annotations.track.data')}</h3>
            <Badge variant="outline">{t('tgcAihub.annotations.track.requiresAidevops')}</Badge>
          </div>
          <p className="mt-2 text-sm text-text-secondary">
            {t('tgcAihub.annotations.track.dataDesc')}
          </p>
        </Link>

        <Link
          to="multi"
          className={cn(
            'rounded-lg border border-border-button p-4 transition-colors',
            'hover:border-accent-primary/60 hover:bg-bg-secondary',
          )}
          data-testid="annotation-track-multi"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-medium">{t('tgcAihub.annotations.track.multi')}</h3>
            <Badge variant="secondary">{t('tgcAihub.annotations.track.available')}</Badge>
          </div>
          <p className="mt-2 text-sm text-text-secondary">
            {t('tgcAihub.annotations.track.multiDesc')}
          </p>
        </Link>

        <div
          className="rounded-lg border border-dashed border-border-button p-4 opacity-70"
          data-testid="annotation-track-graph"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-base font-medium">{t('tgcAihub.annotations.track.graph')}</h3>
            <Badge variant="outline">{t('tgcAihub.annotations.track.soon')}</Badge>
          </div>
          <p className="mt-2 text-sm text-text-secondary">
            {t('tgcAihub.annotations.track.graphDesc')}
          </p>
        </div>
      </div>

      <section className="flex flex-col gap-2" data-testid="annotation-recent">
        <h3 className="text-sm font-medium text-text-secondary">
          {t('tgcAihub.annotations.recent.title')}
        </h3>
        {loading && <Skeleton className="h-16 w-full" />}
        {error && (
          <div className="rounded-md border border-state-error/40 bg-state-error/5 px-3 py-2 text-sm text-state-error">
            {t('tgcAihub.annotations.recent.loadFailed')}: {error}
          </div>
        )}
        {!loading && !error && recent.length === 0 && (
          <p className="text-sm text-text-secondary">{t('tgcAihub.annotations.recent.empty')}</p>
        )}
        <ul className="flex flex-col gap-1">
          {recent.map((task) => (
            <li key={task.id}>
              <Link
                to={`multi/${task.id}`}
                className="flex items-center justify-between rounded-md px-2 py-1.5 text-sm hover:bg-bg-secondary"
                data-testid={`annotation-recent-${task.id}`}
              >
                <span className="truncate">{task.title}</span>
                <span className="ml-2 shrink-0 text-xs text-text-secondary">
                  {t(`tgcAihub.annotations.status.${task.status}`, { defaultValue: task.status })}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
