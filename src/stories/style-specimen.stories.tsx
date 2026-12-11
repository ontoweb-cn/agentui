import { useEffect } from 'react';

/**
 * style-tokens 交付的视觉标本页（TC-STY-05）。
 * 用法：/iframe.html?id=style-specimen--default&viewMode=story&skin=<id>&mode=<dark|light>
 * 只依赖 CSS 变量（data-skin + .dark），不依赖 ThemeProvider。
 */

const RadiusBox = ({ cls, label }: { cls: string; label: string }) => (
  <div className="flex flex-col items-center gap-1">
    <div
      className={`h-12 w-16 border border-border-button bg-bg-card ${cls}`}
    />
    <span className="text-xs text-text-secondary">{label}</span>
  </div>
);

const StyleSpecimen = () => {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const skin = q.get('skin');
    const mode = q.get('mode');
    const root = document.documentElement;
    if (skin && skin !== 'default') root.setAttribute('data-skin', skin);
    else root.removeAttribute('data-skin');
    root.classList.toggle('dark', mode === 'dark');
  }, []);
  return (
    <div className="flex min-h-screen flex-col gap-6 bg-bg-base p-8 text-text-primary">
      <section className="flex flex-wrap items-center gap-3">
        <button className="rounded-md bg-primary px-4 py-2 text-sm text-primary-foreground shadow-xs hover:bg-primary/90">
          主按钮 default
        </button>
        <button className="rounded-md border-0.5 border-border-button bg-bg-input px-4 py-2 text-sm text-text-secondary hover:border-border-default hover:text-text-primary">
          outline
        </button>
        <button className="rounded-md border border-dashed border-border-button px-4 py-2 text-sm text-text-secondary">
          dashed
        </button>
        <button className="rounded-md bg-bg-card px-4 py-2 text-sm">
          secondary
        </button>
        <button className="rounded-md bg-destructive px-4 py-2 text-sm text-white">
          destructive
        </button>
        <button className="text-sm text-accent-primary-text underline underline-offset-4">
          link 文字色
        </button>
        <button className="rounded-md bg-border-button px-4 py-2 text-sm text-state-error">
          danger-hover 态
        </button>
      </section>

      <section className="flex flex-wrap gap-6 text-sm">
        <span className="text-state-error">错误文字 state-error</span>
        <span className="text-state-error-text">错误配对 -text</span>
        <span className="text-state-success">成功文字</span>
        <span className="text-state-success-text">成功配对 -text</span>
        <span className="text-state-warning">警告文字</span>
        <span className="text-state-warning-text">警告配对 -text</span>
        <span className="text-accent-primary">品牌原值作文字</span>
        <span className="text-accent-primary-text">品牌安全文字</span>
        <span className="text-text-secondary">次级文字</span>
        <span className="text-text-disabled">禁用文字</span>
      </section>

      <section className="flex items-end gap-4 rounded-lg border border-border-default bg-bg-component p-4">
        <RadiusBox cls="rounded-sm" label="sm" />
        <RadiusBox cls="rounded-md" label="md" />
        <RadiusBox cls="rounded-lg" label="lg" />
        <RadiusBox cls="rounded-xl" label="xl" />
        <RadiusBox cls="rounded-full" label="full" />
        <span className="ml-auto inline-flex items-center gap-2 rounded-full bg-accent-primary-5 px-3 py-1 text-xs text-accent-primary-text">
          <span className="size-2 rounded-full bg-accent-primary" /> 选中态浅底
        </span>
      </section>

      <section className="grid grid-cols-4 gap-3 text-xs">
        <div className="rounded-md border border-border-button bg-bg-base p-3">
          bg-base / border-button
        </div>
        <div className="rounded-md bg-bg-muted p-3 text-muted-foreground">
          bg-muted
        </div>
        <div className="rounded-md bg-background p-3 text-foreground">
          bg-background
        </div>
        <div className="rounded-md border border-input bg-transparent p-3 text-muted-foreground">
          border-input
        </div>
      </section>

      <section className="flex gap-3">
        <div className="w-40 rounded-lg bg-sidebar p-3 text-sidebar-foreground shadow-[0_0_0_1px_var(--sidebar-border)]">
          <div className="text-sm font-medium">sidebar</div>
          <div className="mt-1 text-xs text-sidebar-foreground/70">
            border 用 var(--sidebar-border)
          </div>
        </div>
        <div className="w-40 rounded-lg border-0 border-b border-border-default bg-bg-canvas p-3 text-xs text-text-secondary">
          bg-canvas 条
        </div>
      </section>
    </div>
  );
};

export default {
  title: 'Style/Specimen',
  parameters: { layout: 'fullscreen' },
};
export const Default = { render: () => <StyleSpecimen /> };
