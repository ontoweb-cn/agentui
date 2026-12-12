// 嵌入图标与 EmbedAppModal 已随 system tokens 面退役移除（D-PYF-05，
// pyexit-final 2026-12-12）：embed 流程的 auth=beta 取自 tokens 面
// （rag-go W6 已删），整链已死。
import { cn } from '@/lib/utils';

export function IntellectLogo({
  onClick,
}: {
  onClick?: React.MouseEventHandler<HTMLHeadingElement>;
}) {
  return (
    <div className="flex gap-4 items-center">
      <h1
        onClick={onClick}
        className={cn(
          'text-4xl font-bold bg-linear-to-l from-[#40EBE3] to-[#4A51FF] bg-clip-text',
        )}
      >
        Intellect
      </h1>
    </div>
  );
}
