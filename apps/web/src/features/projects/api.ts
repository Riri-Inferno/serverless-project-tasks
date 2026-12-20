import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { InferResponseType } from 'hono/client';
import { client, isConflict, parseResponse } from '../../lib/api-client.ts';

export type Project = InferResponseType<typeof client.api.projects.$get, 200>[number];

const projectsKey = ['projects'] as const;

export const useProjects = () =>
  useQuery({
    queryKey: projectsKey,
    queryFn: () => parseResponse(client.api.projects.$get()),
  });

// 書き込みのあとは一覧を読み込み直す。409（ほかの人が先に更新）のときも最新を取り直す
const useInvalidateOnSettled = () => {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: projectsKey });
};

export const useCreateProject = () => {
  const invalidate = useInvalidateOnSettled();
  return useMutation({
    mutationFn: (name: string) => parseResponse(client.api.projects.$post({ json: { name } })),
    onSettled: invalidate,
  });
};

export const useUpdateProject = () => {
  const invalidate = useInvalidateOnSettled();
  return useMutation({
    mutationFn: (input: { id: string; name: string; version: number }) =>
      parseResponse(
        client.api.projects[':id'].$patch({
          param: { id: input.id },
          json: { name: input.name, version: input.version },
        }),
      ),
    onSettled: invalidate,
  });
};

export const useDeleteProject = () => {
  const invalidate = useInvalidateOnSettled();
  return useMutation({
    mutationFn: (id: string) =>
      parseResponse(client.api.projects[':id'].$delete({ param: { id } })),
    onSettled: invalidate,
  });
};

export { isConflict };
