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
      <span className="block text-label text-fg-muted">{memo.text}</span>
    );
  }

  return (
    <span className="flex items-baseline gap-1.5 text-label text-honey">
      <span
        aria-hidden
        className="inline-block w-1 h-1 shrink-0 -translate-y-0.5 rounded-full bg-honey"
      />
      <span>{memo.text}</span>
    </span>
  );
}

export { SetlistRowMemo };
