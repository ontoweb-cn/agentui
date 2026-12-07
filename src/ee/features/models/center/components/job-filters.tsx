import { Button } from '@/components/ui/button';
import { SearchInput } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useTranslation } from 'react-i18next';

const STATUS_OPTIONS = [
  'draft',
  'queued',
  'running',
  'succeeded',
  'failed',
  'cancelled',
  'paused',
] as const;

export function JobFilters({
  keyword,
  status,
  onKeywordChange,
  onStatusChange,
  onClear,
}: {
  keyword: string;
  status: string;
  onKeywordChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border-button bg-bg-card/30 p-3">
      <SearchInput
        value={keyword}
        onChange={(event) => onKeywordChange(event.target.value)}
        placeholder={t('models.center.jobs.search')}
        className="h-8 w-full sm:w-72"
        data-testid="model-job-search"
      />
      <Select
        value={status || 'all'}
        onValueChange={(value) => onStatusChange(value === 'all' ? '' : value)}
      >
        <SelectTrigger className="w-40">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">
            {t('models.center.filters.allStatuses')}
          </SelectItem>
          {STATUS_OPTIONS.map((item) => (
            <SelectItem key={item} value={item}>
              {t(`models.center.status.${item}`)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {(keyword || status) && (
        <Button variant="ghost" size="sm" onClick={onClear}>
          {t('models.center.filters.clear')}
        </Button>
      )}
    </div>
  );
}
