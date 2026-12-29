import type { RowMemo } from '@/types/setlist-readiness';

interface SetlistRowMemoProps {
  memo: RowMemo;
}

function SetlistRowMemo({ memo }: SetlistRowMemoProps) {
  if (memo.kind === 'none') {
    return null;
  }

  return <span className="block text-label text-fg-muted">{memo.text}</span>;
}

export { SetlistRowMemo };
