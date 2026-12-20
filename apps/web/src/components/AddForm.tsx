import { type FormEvent, useState } from 'react';
import { Button } from './dads/Button';
import { Input } from './dads/Input';

type Props = {
  label: string;
  isPending: boolean;
  onAdd: (value: string) => void;
};

// 1行入力して追加するフォーム（プロジェクトとタスクで共通）
export const AddForm = ({ label, isPending, onAdd }: Props) => {
  const [value, setValue] = useState('');

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = value.trim();
    if (!trimmed) return;
    onAdd(trimmed);
    setValue('');
  };

  return (
    <form onSubmit={handleSubmit} className="flex gap-2">
      <Input
        aria-label={label}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        blockSize="md"
        className="min-w-0 flex-1"
      />
      <Button type="submit" variant="solid-fill" size="md" aria-disabled={isPending || undefined}>
        追加
      </Button>
    </form>
  );
};
