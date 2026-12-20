import { useState } from 'react';
import { AddForm } from '../../../components/AddForm';
import { Button } from '../../../components/dads/Button';
import { ErrorText } from '../../../components/dads/ErrorText';
import { Heading, HeadingTitle } from '../../../components/dads/Heading';
import { InlineEdit } from '../../../components/InlineEdit';
import { toApiError } from '../../../lib/api-client.ts';
import {
  type Project,
  useCreateProject,
  useDeleteProject,
  useProjects,
  useUpdateProject,
} from '../api.ts';

type Props = {
  selectedId: string | undefined;
  onSelect: (project: Project | undefined) => void;
};

export const ProjectList = ({ selectedId, onSelect }: Props) => {
  const projects = useProjects();
  const createProject = useCreateProject();
  const updateProject = useUpdateProject();
  const deleteProject = useDeleteProject();
  const [editingId, setEditingId] = useState<string>();
  const [errorMessage, setErrorMessage] = useState<string>();

  const handlers = {
    onError: (err: unknown) => setErrorMessage(toApiError(err).message),
    onSuccess: () => setErrorMessage(undefined),
  };

  const handleDelete = (project: Project) => {
    if (!window.confirm(`「${project.name}」とそのタスクをすべて削除します。よろしいですか？`))
      return;
    deleteProject.mutate(project.id, {
      ...handlers,
      onSuccess: () => {
        setErrorMessage(undefined);
        if (project.id === selectedId) onSelect(undefined);
      },
    });
  };

  return (
    <section className="flex flex-col gap-4 rounded-12 bg-white p-6">
      <Heading size="20">
        <HeadingTitle level="h2">プロジェクト</HeadingTitle>
      </Heading>

      <AddForm
        label="新しいプロジェクトの名前"
        isPending={createProject.isPending}
        onAdd={(name) => createProject.mutate(name, handlers)}
      />

      {errorMessage && <ErrorText role="alert">{errorMessage}</ErrorText>}
      {projects.isPending && <p>読み込み中…</p>}
      {projects.isError && <ErrorText>{toApiError(projects.error).message}</ErrorText>}
      {projects.data?.length === 0 && <p className="text-solid-gray-600">まだありません</p>}

      <ul className="flex flex-col gap-1">
        {projects.data?.map((project) => (
          <li
            key={project.id}
            className={`flex items-center gap-2 rounded-8 px-2 py-1 ${
              project.id === selectedId ? 'bg-key-50' : ''
            }`}
          >
            {editingId === project.id ? (
              <InlineEdit
                label="プロジェクトの名前"
                value={project.name}
                onCancel={() => setEditingId(undefined)}
                onSave={(name) => {
                  setEditingId(undefined);
                  updateProject.mutate(
                    { id: project.id, name, version: project.version },
                    handlers,
                  );
                }}
              />
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => onSelect(project)}
                  aria-current={project.id === selectedId || undefined}
                  className="min-w-0 flex-1 break-words text-left text-std-16N-170 hover:underline"
                >
                  {project.name}
                </button>
                <Button variant="text" size="xs" onClick={() => setEditingId(project.id)}>
                  名前を変更
                </Button>
                <Button variant="text" size="xs" onClick={() => handleDelete(project)}>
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
