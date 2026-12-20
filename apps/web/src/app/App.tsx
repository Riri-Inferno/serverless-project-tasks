import { useState } from 'react';
import { Heading, HeadingTitle } from '../components/dads/Heading';
import type { Project } from '../features/projects/api.ts';
import { ProjectList } from '../features/projects/components/ProjectList';
import { TaskList } from '../features/tasks/components/TaskList';

export const App = () => {
  const [selected, setSelected] = useState<Project>();

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 md:px-8">
      <div className="flex items-center gap-3">
        <img src="/icon.svg" alt="" width={40} height={40} />
        <Heading size="28">
          <HeadingTitle level="h1">プロジェクトとタスク</HeadingTitle>
        </Heading>
      </div>
      <div className="grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <ProjectList selectedId={selected?.id} onSelect={setSelected} />
        {selected ? (
          <TaskList key={selected.id} project={selected} />
        ) : (
          <p className="rounded-12 bg-white p-6 text-solid-gray-600">
            プロジェクトを選ぶと、タスクが表示されます
          </p>
        )}
      </div>
      <footer className="text-dns-14N-130 text-solid-gray-600">
        バージョン: {__APP_VERSION__}
      </footer>
    </div>
  );
};
