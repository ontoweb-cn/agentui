// tgc-aihub 模块词条(en)。经 feature manifest i18n.lazy 合并进 translation 命名空间。

export default {
  tgcAihub: {
    centers: {
      dev: {
        subtitle: 'Unified workspace for apps, datasets and teams (Dev Center)',
      },
      apps: {
        subtitle: 'App management and organizational marketplace entry (App Center)',
      },
      components: {
        subtitle: 'Unified view of published components and tool services (Component Center)',
      },
      knowledge: {
        subtitle: 'FAQ and document knowledge bases (Knowledge Center)',
      },
      models: {
        subtitle: 'Model catalog, release and playground entry (Model Center)',
      },
    },
    entries: {
      myApps: {
        label: 'My Apps',
        description: 'Develop and manage agent and workflow apps with visual canvas',
      },
      chatApps: {
        label: 'Chat Apps',
        description: 'Conversation management and preview for chat apps',
      },
      tasks: {
        label: 'Task Center',
        description: 'Unified view of KG, training and annotation tasks',
      },
      datasets: {
        label: 'Datasets',
        description: 'Training/evaluation dataset management and annotation',
      },
      team: {
        label: 'My Team',
        description: 'Team members and project permissions',
      },
      appManagement: {
        label: 'App Management',
        description: 'App catalog, publish/offline, preview and details',
      },
      idpApps: {
        label: 'App Onboarding (IdP)',
        description: 'IdP app onboarding, permission catalog and project/team mapping (admin)',
      },
      market: {
        label: 'Resource Market',
        description: 'Organizational AI asset market (apps/components/datasets/models)',
      },
      skills: {
        label: 'Skill Components',
        description: 'Manage and publish built-in/API/skill tool components',
      },
      mcp: {
        label: 'MCP Services',
        description: 'Register and manage MCP tool services',
      },
      modelManagement: {
        label: 'Model Management',
        description: 'Model onboarding, release records and status',
      },
      modelPreference: {
        label: 'Model Preference',
        description: 'Default model and inference parameter settings',
      },
    },
    tasks: {
      title: 'Task Center',
      subtitle: 'Unified view of KG, training and annotation tasks (read & stop)',
      refresh: 'Refresh',
      loadMore: 'Load more',
      loading: 'Loading tasks…',
      empty: 'No tasks.',
      degraded: 'Showing mirror snapshot; upstream unavailable',
      events: 'Event timeline',
      eventsEmpty: 'No events for this task.',
      filter: {
        keyword: 'Search title or id',
        allStatus: 'All statuses',
        allSource: 'All sources',
        allDomain: 'All domains',
      },
      status: {
        queued: 'Queued',
        running: 'Running',
        succeeded: 'Succeeded',
        failed: 'Failed',
        cancelled: 'Cancelled',
        paused: 'Paused',
        unknown: 'Unknown',
      },
      source: {
        ontoweb: 'Knowledge Graph',
        aidevops: 'Training',
        aihub: 'AI Hub',
      },
      domain: {
        kg: 'Knowledge Graph',
        training: 'Training',
        annotation: 'Annotation',
      },
      col: {
        title: 'Task',
        source: 'Source',
        type: 'Type',
        status: 'Status',
        progress: 'Progress',
        createdAt: 'Created',
        actions: 'Actions',
      },
      action: {
        detail: 'Details',
        close: 'Close',
      },
      op: {
        cancel: 'Stop',
        pause: 'Pause',
        resume: 'Resume',
        retry: 'Retry',
      },
      warning: {
        OWNER_FILTER_UNAVAILABLE: '“Only mine” is unavailable (owner mapping pending); showing all tasks',
        ANNOTATION_PAGING_EXCLUDED: 'Annotation tasks are excluded when paging across sources',
      },
    },
    portal: {
      embedded: 'Portal',
      empty: 'No entries in this center yet.',
    },
  },
};
