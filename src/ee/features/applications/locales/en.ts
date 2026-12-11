export default {
  applications: {
    zones: {
      title: 'Zones',
      switch: 'Switch zone',
      models: 'Model zone',
      cluster: 'Cluster zone',
      apps: 'Application zone',
    },
    landing: {
      title: 'System zones',
      description:
        'Pick a zone to start. The model zone depends on the deployment capability; the cluster zone is under construction.',
      modelsDescription: 'Model services, resources and operations',
      clusterDescription:
        'Cluster resources and operations (under construction)',
      appsDescription: 'Apps and system service configuration',
      modelsDisabledReason:
        'Model zone is not ready: configure the AIStack secret and unified identity (uid) under System Services.',
    },
    cluster: {
      title: 'Cluster zone',
      overview: 'Cluster overview',
      badge: 'Under construction',
      description:
        'Cluster resource overview, node and scheduling operations are under construction and will appear here.',
    },
    title: 'Apps',
    subtitle: 'APP plugins built on the feature module system',
    enter: 'Open',
    empty: 'No apps yet',
    emptyDescription:
      'Declare the app metadata in a module manifest to register an app plugin',
    tabs: {
      apps: 'Apps',
      services: 'System services',
    },
    services: {
      title: 'System services',
      subtitle:
        'Configure downstream services AgentUI calls: enablement, base URL, authentication mode and timeouts. Only the env var name is stored; secrets are never echoed.',
      loading: 'Loading…',
      loadFailed: 'Failed to load system service configuration',
      retry: 'Retry',
      refresh: 'Refresh',
      readOnly:
        'Read-only: admin or owner role is required to change system service settings.',
      communityReadOnly:
        'Read-only: the community edition needs the deployment admin token to change system services. Enter the token below to unlock.',
      adminTokenLabel: 'Admin token',
      adminTokenUnlock: 'Unlock',
      adminTokenLock: 'Lock and return to read-only',
      adminTokenInvalid:
        'Invalid token, or the deployment has no admin token configured.',
      enabled: 'Enabled',
      disabled: 'Disabled',
      toggle: 'Enable or disable',
      check: 'Check connectivity',
      baseUrl: 'Base URL',
      authMode: 'Auth mode',
      audience: 'Audience',
      timeout: 'Timeout (ms)',
      secret: 'Credential',
      secretConfigured: 'Configured',
      secretNotConfigured: 'Not configured',
      secretEnv: 'Secret env var name',
      secretEnvHint:
        'Only the environment variable name is stored; the value stays in the deployment environment and is never echoed.',
      secretValue: 'Service secret',
      secretClear: 'Clear secret',
      secretValueHint:
        'Paste the service-account API key. Stored encrypted, write-only, never echoed. A connectivity probe runs before saving; changes take effect immediately without restart.',
      forceSave: 'Save anyway (skip probe)',
      sourceBadge: {
        env: 'Deployment env',
        ui: 'Configured here',
        default: 'Default',
      },
      runtimeStatus: {
        title: 'Runtime status',
        coarseMember:
          'Some configuration is not ready (contact an administrator)',
        memberOk: 'Configuration ready',
      },
      impact: {
        aistackEnabledOff:
          'aistack master switch is off: the model zone and proxy are unavailable',
        baseUrlMissing: 'Service base URL is not configured',
        aistackApiKeyMissing:
          'Service secret is not configured: the model zone entry stays hidden',
        uidMissing:
          'Unified identity (uid) is not configured: the model zone stays hidden; requires deployment-side UID settings',
      },
      updatedAt: 'Updated',
      save: 'Save',
      cancel: 'Cancel',
      health: {
        healthy: 'Healthy',
        reachable: 'Reachable (unverified)',
        unhealthy: 'Unavailable',
        unknown: 'Unknown',
      },
      authModes: {
        uid_assertion: 'UID assertion',
        casdoor_oidc: 'Casdoor OIDC',
        service_token: 'Service token',
      },
      error: {
        baseUrlRequired: 'Base URL is required',
        invalidUrl: 'Base URL must be an http/https URL',
        audienceRequired: 'Audience is required',
        timeoutInvalid: 'Timeout must be an integer between 1000 and 120000',
        secretEnvInvalid:
          'Secret env var name must start with an uppercase letter and contain only A-Z, 0-9 and _',
      },
      items: {
        team: 'Team collaboration',
        'kb-app': 'Knowledge base app',
        rag: 'RAG retrieval',
        dsl: 'DSL execution',
        mem: 'Memory service',
        aistack: 'AIStack model platform',
        aidevops: 'AIDevOps',
      },
      itemDescriptions: {
        team: 'Team members, projects and permissions',
        'kb-app': 'Knowledge base data and admin plane',
        rag: 'Retrieval, canvas and agent runtime',
        dsl: 'Canvas/flow DSL execution engine',
        mem: 'Long-term memory read/write service',
        aistack: 'Model deployment and inference gateway',
        aidevops: 'Delivery and CI/CD pipeline service',
      },
    },
  },
};
