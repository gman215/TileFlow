import React from 'react';
import { saveProject, useProjects } from '../../offline/projects';
import { useTileFlowStore } from '../../store/tileFlowStore';
import { openProjects } from '../Projects/ProjectsHost';

/** The project's name, Save, and the way to the others. What Save did is said by `ProjectsHost` (030). */
export default function ProjectPanel() {
  const projectName = useTileFlowStore((s) => s.projectName);
  const setProjectName = useTileFlowStore((s) => s.setProjectName);
  const saving = useProjects((s) => s.saving);

  return (
    <div className="px-4 py-4 space-y-3">
      <h3 className="section-header">Project</h3>

      <label className="block">
        <span className="input-label block">Name</span>
        <input type="text" maxLength={200} className="input-field coarse:min-h-12" value={projectName} onChange={(e) => setProjectName(e.target.value)} />
      </label>

      <div className="flex gap-2">
        <button onClick={() => void saveProject()} disabled={saving} className="btn-primary flex-1 coarse:min-h-12">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button onClick={openProjects} className="btn-secondary flex-1 coarse:min-h-12" data-testid="panel-projects">
          Projects
        </button>
      </div>
    </div>
  );
}
