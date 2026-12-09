import React from 'react';
import { Outlet } from 'react-router-dom';
import { useViewAs } from './finance/ViewAsContext';

// Thin View-As remount wrapper for Finance routes.
// Column 2 L4 Filter Pane is rendered by SynolicWorkspaceShell directly from Supabase saas.entities.
const ContextLayout = () => {
  const { viewAsId } = useViewAs();

  return (
    <div className="flex-1 h-full min-w-0 flex flex-col overflow-hidden relative">
      {/* Re-mount on View-As change so finance data re-fetches as the new identity */}
      <React.Fragment key={viewAsId || 'owner'}>
        <Outlet />
      </React.Fragment>
    </div>
  );
};

export default ContextLayout;
