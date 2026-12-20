import { type FormEvent, useState } from 'react';
import { Button } from './dads/Button';
import { Input } from './dads/Input';

type Props = {
  label: string;
  value: string;
  onSave: (value: string) => void;
  onCancel: () => void;
};

// 名前をその場で書き換える入力欄（プロジェクト名・タスク名で共通）
export const InlineEdit = ({ label, value, onSave, onCancel }: Props) => {
  const [draft, setDraft] = useState(value);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || trimmed === value) return onCancel();
    onSave(trimmed);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-1 flex-wrap items-center gap-2">
      <Input
        aria-label={label}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        blockSize="sm"
        className="min-w-0 flex-1"
        autoFocus
      />
      <Button type="submit" variant="solid-fill" size="xs">
        保存
      </Button>
      <Button type="button" variant="text" size="xs" onClick={onCancel}>
        キャンセル
      </Button>
    </form>
  );
};
