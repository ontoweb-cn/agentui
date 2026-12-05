import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import {
  LucideChevronDown,
  LucideChevronRight,
  LucideLayers3,
  LucidePanelLeftClose,
  LucidePanelLeftOpen,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import {
  findModelCenterActiveTrail,
  flattenModelCenterNav,
  type ModelCenterNavKey,
  type ModelCenterNavNode,
} from '../nav';

interface ModelCenterSidebarProps {
  nodes: ModelCenterNavNode[];
  pathname: string;
  collapsed: boolean;
  onCollapsedChange: (collapsed: boolean) => void;
}

export function ModelCenterSidebar({
  nodes,
  pathname,
  collapsed,
  onCollapsedChange,
}: ModelCenterSidebarProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const activeTrail = useMemo(
    () => findModelCenterActiveTrail(nodes, pathname),
    [nodes, pathname],
  );
  const activeKey = activeTrail.at(-1)?.key;
  const activeKeys = useMemo(
    () => new Set(activeTrail.map((node) => node.key)),
    [activeTrail],
  );
  const [openKeys, setOpenKeys] = useState<Set<ModelCenterNavKey>>(
    () =>
      new Set(
        flattenModelCenterNav(nodes)
          .filter((node) => node.defaultOpen)
          .map((node) => node.key),
      ),
  );

  useEffect(() => {
    setOpenKeys((current) => {
      const next = new Set(current);
      for (const node of activeTrail) {
        if (node.children?.length) next.add(node.key);
      }
      return next;
    });
  }, [activeTrail]);

  const toggleOpen = (key: ModelCenterNavKey) => {
    setOpenKeys((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  return (
    <aside
      className={cn(
        'flex w-16 shrink-0 flex-col overflow-hidden bg-bg-base',
        !collapsed && 'md:w-[303px]',
      )}
      data-testid="model-center-sidebar"
    >
      <header className="flex min-h-12 items-center gap-2 px-2 md:px-5">
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 md:justify-start">
          <span className="grid size-8 shrink-0 place-items-center rounded-md bg-bg-card text-text-primary">
            <LucideLayers3 className="size-4" />
          </span>
          <span
            className={cn(
              'hidden min-w-0 truncate text-base font-medium text-text-primary md:inline',
              collapsed && 'md:hidden',
            )}
          >
            {t('tgcAihub.modelCenter.title')}
          </span>
        </div>
        <Button
          variant="transparent"
          size="icon-sm"
          className="hidden border-0 md:inline-flex"
          aria-label={t(
            collapsed ? 'header.expandSidebar' : 'header.collapseSidebar',
          )}
          title={t(
            collapsed ? 'header.expandSidebar' : 'header.collapseSidebar',
          )}
          onClick={() => onCollapsedChange(!collapsed)}
        >
          {collapsed ? <LucidePanelLeftOpen /> : <LucidePanelLeftClose />}
        </Button>
      </header>

      <nav className="mt-4 flex-1 overflow-y-auto overflow-x-hidden pb-4">
        <ul className="flex flex-col gap-1 px-2 md:px-4">
          {nodes.map((node) => (
            <NavTreeNode
              key={node.key}
              node={node}
              depth={0}
              openKeys={openKeys}
              activeKey={activeKey}
              activeKeys={activeKeys}
              collapsed={collapsed}
              onNavigate={navigate}
              onToggleOpen={toggleOpen}
            />
          ))}
        </ul>
      </nav>
    </aside>
  );
}

export function ModelCenterMobileSectionNav({
  nodes,
  pathname,
}: {
  nodes: ModelCenterNavNode[];
  pathname: string;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const activeTrail = useMemo(
    () => findModelCenterActiveTrail(nodes, pathname),
    [nodes, pathname],
  );
  const root = activeTrail[0];
  if (!root?.children?.length) return null;

  const leaves = flattenModelCenterNav(root.children).filter(
    (node) => node.path && !node.children?.length,
  );
  return (
    <nav
      className="mb-3 flex gap-1.5 overflow-x-auto pb-1 md:hidden"
      aria-label={t('tgcAihub.modelCenter.nav.models')}
      data-testid="model-center-mobile-section-nav"
    >
      {leaves.map((node) => {
        const active = activeTrail.at(-1)?.key === node.key;
        return (
          <Button
            key={node.key}
            variant={active ? 'default' : 'secondary'}
            size="sm"
            className="shrink-0"
            onClick={() => node.path && navigate(node.path)}
            aria-current={active ? 'page' : undefined}
          >
            {t(node.labelKey)}
          </Button>
        );
      })}
    </nav>
  );
}

function NavTreeNode({
  node,
  depth,
  openKeys,
  activeKey,
  activeKeys,
  collapsed,
  onNavigate,
  onToggleOpen,
}: {
  node: ModelCenterNavNode;
  depth: number;
  openKeys: Set<ModelCenterNavKey>;
  activeKey?: ModelCenterNavKey;
  activeKeys: Set<ModelCenterNavKey>;
  collapsed: boolean;
  onNavigate: (path: string) => void;
  onToggleOpen: (key: ModelCenterNavKey) => void;
}) {
  const { t } = useTranslation();
  const Icon = node.icon;
  const hasChildren = Boolean(node.children?.length);
  const isOpen = openKeys.has(node.key);
  const isLeafActive = activeKey === node.key;
  const isAncestorActive = !isLeafActive && activeKeys.has(node.key);
  const label = t(node.labelKey);
  const hiddenOnCollapsedDesktop = collapsed && depth > 0;
  const indentClass = depth === 0 ? 'ps-2' : depth === 1 ? 'ps-5' : 'ps-9';

  return (
    <li
      className={cn('min-w-0', hiddenOnCollapsedDesktop && 'md:hidden')}
      data-testid={node.testId}
    >
      <div className={cn('flex min-w-0 items-center gap-1', indentClass)}>
        <Button
          block
          variant="ghost"
          size="sm"
          className={cn(
            'h-9 min-w-0 justify-start gap-2 px-2 text-sm',
            'max-md:size-10 max-md:justify-center max-md:p-0',
            collapsed && depth === 0 && 'md:size-10 md:justify-center md:p-0',
            isLeafActive && 'bg-bg-card text-text-primary',
            isAncestorActive && 'text-text-primary',
          )}
          onClick={() => node.path && onNavigate(node.path)}
          disabled={!node.path}
          aria-current={isLeafActive ? 'page' : undefined}
          aria-expanded={hasChildren ? isOpen : undefined}
          title={label}
        >
          <Icon className="size-4 shrink-0" />
          <span
            className={cn(
              'min-w-0 truncate',
              'max-md:hidden',
              collapsed && depth === 0 && 'md:hidden',
            )}
          >
            {label}
          </span>
        </Button>
        {hasChildren ? (
          <Button
            variant="ghost"
            size="icon-sm"
            className="hidden shrink-0 md:inline-flex"
            onClick={() => onToggleOpen(node.key)}
            aria-label={label}
            aria-expanded={isOpen}
            title={label}
          >
            {isOpen ? (
              <LucideChevronDown className="size-3.5" />
            ) : (
              <LucideChevronRight className="size-3.5" />
            )}
          </Button>
        ) : null}
      </div>

      {hasChildren && isOpen ? (
        <ul className="mt-1 hidden flex-col gap-1 md:flex">
          {node.children?.map((child) => (
            <NavTreeNode
              key={child.key}
              node={child}
              depth={depth + 1}
              openKeys={openKeys}
              activeKey={activeKey}
              activeKeys={activeKeys}
              collapsed={collapsed}
              onNavigate={onNavigate}
              onToggleOpen={onToggleOpen}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}
