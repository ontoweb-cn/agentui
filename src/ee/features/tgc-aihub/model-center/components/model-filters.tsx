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
  'building',
  'online',
  'offline',
  'published',
  'unpublished',
  'failed',
] as const;

export function ModelFilters({
  keyword,
  status,
  tags,
  availableTags,
  onKeywordChange,
  onStatusChange,
  onTagToggle,
  onClear,
  hideStatus = false,
}: {
  keyword: string;
  status: string;
  tags: string[];
  availableTags: string[];
  onKeywordChange: (value: string) => void;
  onStatusChange: (value: string) => void;
  onTagToggle: (value: string) => void;
  onClear: () => void;
  hideStatus?: boolean;
}) {
  const { t } = useTranslation();

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border-button bg-bg-card/30 p-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={keyword}
          onChange={(event) => onKeywordChange(event.target.value)}
          placeholder={t('tgcAihub.modelCenter.filters.search')}
          className="h-8 w-full sm:w-72"
          data-testid="model-filter-search"
        />
        {hideStatus ? null : (
          <Select
            value={status || 'all'}
            onValueChange={(value) => onStatusChange(value === 'all' ? '' : value)}
          >
            <SelectTrigger className="w-40" data-testid="model-filter-status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">
                {t('tgcAihub.modelCenter.filters.allStatuses')}
              </SelectItem>
              {STATUS_OPTIONS.map((item) => (
                <SelectItem key={item} value={item}>
                  {t(`tgcAihub.modelCenter.status.${item}`)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        {(keyword || status || tags.length > 0) && (
          <Button variant="ghost" size="sm" onClick={onClear}>
            {t('tgcAihub.modelCenter.filters.clear')}
          </Button>
        )}
      </div>

      {availableTags.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs text-text-secondary">
            {t('tgcAihub.modelCenter.filters.tags')}
          </span>
          {availableTags.map((tag) => {
            const active = tags.includes(tag);
            return (
              <Button
                key={tag}
                variant={active ? 'default' : 'secondary'}
                size="auto"
                className="px-2 py-0.5 text-xs"
                onClick={() => onTagToggle(tag)}
                data-testid={`model-filter-tag-${tag}`}
              >
                {tag}
              </Button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
