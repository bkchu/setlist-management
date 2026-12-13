import { cn } from '@/lib/utils';
import type { RowMemo } from '@/types/setlist-readiness';

interface SetlistRowMemoProps {
  memo: RowMemo;
}

function SetlistRowMemo({ memo }: SetlistRowMemoProps): JSX.Element | null {
  if (memo.kind === 'none') {
    return null;
  }

  if (memo.kind === 'neutral') {
    return (
      <span className={cn('block font-mono text-label text-fg-dim mt-0.5')}>
        {memo.text}
      </span>
    );
  }

  return (
    <span className={cn('flex items-center gap-1.5 font-mono text-label text-honey mt-0.5')}>
      <span
        aria-hidden
        className="inline-block w-1 h-1 rounded-full bg-honey"
      />
      <span>{memo.text}</span>
    </span>
  );
}

export { SetlistRowMemo };
