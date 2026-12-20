import { useState } from 'react';
import { AddForm } from '../../../components/AddForm';
import { Button } from '../../../components/dads/Button';
import { ErrorText } from '../../../components/dads/ErrorText';
import { Heading, HeadingTitle } from '../../../components/dads/Heading';
import { Select } from '../../../components/dads/Select';
import { InlineEdit } from '../../../components/InlineEdit';
import { toApiError } from '../../../lib/api-client.ts';
import type { Project } from '../../projects/api.ts';
import {
  type Task,
  type TaskStatus,
  taskStatusLabels,
  useCreateTask,
  useDeleteTask,
  useTasks,
  useUpdateTask,
} from '../api.ts';

export const TaskList = ({ project }: { project: Project }) => {
  const tasks = useTasks(project.id);
  const createTask = useCreateTask(project.id);
  const updateTask = useUpdateTask(project.id);
  const deleteTask = useDeleteTask(project.id);
  const [editingId, setEditingId] = useState<string>();
  const [errorMessage, setErrorMessage] = useState<string>();

  const handlers = {
    onError: (err: unknown) => setErrorMessage(toApiError(err).message),
    onSuccess: () => setErrorMessage(undefined),
  };

  const handleDelete = (task: Task) => {
    if (!window.confirm(`「${task.title}」を削除します。よろしいですか？`)) return;
    deleteTask.mutate(task.id, handlers);
  };

  return (
    <section className="flex flex-col gap-4 rounded-12 bg-white p-6">
      <Heading size="20">
        <HeadingTitle level="h2">{project.name} のタスク</HeadingTitle>
      </Heading>

      <AddForm
        label="新しいタスクの名前"
        isPending={createTask.isPending}
        onAdd={(title) => createTask.mutate(title, handlers)}
      />

      {errorMessage && <ErrorText role="alert">{errorMessage}</ErrorText>}
      {tasks.isPending && <p>読み込み中…</p>}
      {tasks.isError && <ErrorText>{toApiError(tasks.error).message}</ErrorText>}
      {tasks.data?.length === 0 && <p className="text-solid-gray-600">まだありません</p>}

      <ul className="flex flex-col divide-y divide-solid-gray-200">
        {tasks.data?.map((task) => (
          <li key={task.id} className="flex flex-wrap items-center gap-2 py-2">
            {editingId === task.id ? (
              <InlineEdit
                label="タスクの名前"
                value={task.title}
                onCancel={() => setEditingId(undefined)}
                onSave={(title) => {
                  setEditingId(undefined);
                  updateTask.mutate({ id: task.id, title, version: task.version }, handlers);
                }}
              />
            ) : (
              <>
                <span
                  className={`flex-1 text-std-16N-170 ${
                    task.status === 'done' ? 'text-solid-gray-536 line-through' : ''
                  }`}
                >
                  {task.title}
                </span>
                <Select
                  aria-label={`「${task.title}」の状態`}
                  blockSize="sm"
                  value={task.status}
                  onChange={(e) =>
                    updateTask.mutate(
                      { id: task.id, status: e.target.value as TaskStatus, version: task.version },
                      handlers,
                    )
                  }
                >
                  {Object.entries(taskStatusLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
                <Button variant="text" size="xs" onClick={() => setEditingId(task.id)}>
                  名前を変更
                </Button>
                <Button variant="text" size="xs" onClick={() => handleDelete(task)}>
                  削除
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
};
