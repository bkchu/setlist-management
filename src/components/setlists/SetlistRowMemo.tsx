import { cn } from '@/lib/utils';
import type { RowMemo } from '@/types/setlist-readiness';

interface SetlistRowMemoProps {
  memo: RowMemo;
}

function SetlistRowMemo({ memo }: SetlistRowMemoProps) {
  if (memo.kind === 'none') {
    return null;
  }

  if (memo.kind === 'neutral') {
    return (
      <span className={cn('block text-label text-fg-muted mt-0.5')}>
        {memo.text}
      </span>
    );
  }

  return (
    <span className={cn('flex items-baseline gap-1.5 text-label text-honey mt-0.5')}>
      <span
        aria-hidden
        className="inline-block w-1 h-1 shrink-0 -translate-y-0.5 rounded-full bg-honey"
      />
      <span>{memo.text}</span>
    </span>
  );
}

export { SetlistRowMemo };
