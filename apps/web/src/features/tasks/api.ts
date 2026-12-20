import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { client, parseResponse } from '../../lib/api-client.ts';

export type Task = InferResponseType<
  (typeof client.api.projects)[':id']['tasks']['$get'],
  200
>[number];
export type TaskStatus = Task['status'];

export const taskStatusLabels: Record<TaskStatus, string> = {
  todo: '未着手',
  doing: '作業中',
  done: '完了',
};

const tasksKey = (projectId: string) => ['projects', projectId, 'tasks'] as const;

export const useTasks = (projectId: string) =>
  useQuery({
    queryKey: tasksKey(projectId),
    queryFn: () =>
      parseResponse(client.api.projects[':id'].tasks.$get({ param: { id: projectId } })),
  });

// 書き込みのあとは、そのプロジェクトのタスク一覧を読み込み直す（409 のときも最新を取り直す）
const useInvalidateTasks = (projectId: string) => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: tasksKey(projectId) });
};

export const useCreateTask = (projectId: string) => {
  const invalidate = useInvalidateTasks(projectId);
  return useMutation({
    mutationFn: (title: string) =>
      parseResponse(
        client.api.projects[':id'].tasks.$post({ param: { id: projectId }, json: { title } }),
      ),
    onSettled: invalidate,
  });
};

export const useUpdateTask = (projectId: string) => {
  const invalidate = useInvalidateTasks(projectId);
  return useMutation({
    mutationFn: (input: { id: string; version: number; title?: string; status?: TaskStatus }) =>
      parseResponse(
        client.api.tasks[':id'].$patch({
          param: { id: input.id },
          json: { title: input.title, status: input.status, version: input.version },
        }),
      ),
    onSettled: invalidate,
  });
};

export const useDeleteTask = (projectId: string) => {
  const invalidate = useInvalidateTasks(projectId);
  return useMutation({
    mutationFn: (id: string) => parseResponse(client.api.tasks[':id'].$delete({ param: { id } })),
    onSettled: invalidate,
  });
};
