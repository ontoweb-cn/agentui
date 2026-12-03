// tgc-aihub 模块词条(zh)。经 feature manifest i18n.lazy 合并进 translation 命名空间。

export default {
  tgcAihub: {
    centers: {
      dev: {
        subtitle: '应用、数据集与团队的统一工作台（开发中心）',
      },
      apps: {
        subtitle: '应用管理与组织级资源市场入口（应用中心）',
      },
      components: {
        subtitle: '已发布组件与工具服务的统一视图（组件中心）',
      },
      knowledge: {
        subtitle: 'FAQ 与文档知识库（知识中心）',
      },
      models: {
        subtitle: '模型清单、发布与体验入口（模型中心）',
      },
    },
    entries: {
      myApps: {
        label: '我的应用',
        description: '智能体与编排应用的开发管理，支持工作流画布编排',
      },
      chatApps: {
        label: '对话应用',
        description: '对话式应用的会话管理与体验',
      },
      tasks: {
        label: '任务中心',
        description: '知识图谱、训练与标注任务的统一视图',
      },
      datasets: {
        label: '数据集',
        description: '训练/评测数据集管理与数据标注',
      },
      team: {
        label: '我的团队',
        description: '团队成员与项目权限管理',
      },
      appManagement: {
        label: '应用管理',
        description: '应用清单、上下架、体验与详情配置',
      },
      idpApps: {
        label: '应用纳管（IdP）',
        description: 'IdP 应用纳管、权限目录与项目/团队映射（管理员）',
      },
      market: {
        label: '资源市场',
        description: '组织级 AI 资产市场（应用/组件/数据集/模型）',
      },
      skills: {
        label: '技能组件',
        description: '内置/API/技能工具组件的管理与发布',
      },
      mcp: {
        label: 'MCP 服务',
        description: 'MCP 工具服务的接入与管理',
      },
      modelMarket: {
        label: '模型市场',
        description: '模型目录、搜索与详情（intellect-aihub）',
      },
      modelPreference: {
        label: '模型偏好',
        description: '默认模型与调用参数设置',
      },
    },
    tasks: {
      title: '任务中心',
      subtitle: '知识图谱、训练与标注任务的统一视图（可查看、可停止）',
      refresh: '刷新',
      loadMore: '加载更多',
      loading: '正在加载任务…',
      empty: '暂无任务。',
      degraded: '数据来自镜像快照，上游暂不可用',
      events: '事件时间线',
      eventsEmpty: '该任务暂无事件记录。',
      filter: {
        keyword: '搜索任务名称或编号',
        allStatus: '全部状态',
        allSource: '全部来源',
        allDomain: '全部域',
      },
      status: {
        queued: '排队中',
        running: '运行中',
        succeeded: '已完成',
        failed: '已失败',
        cancelled: '已取消',
        paused: '已暂停',
        unknown: '未知',
      },
      source: {
        ontoweb: '知识图谱',
        aidevops: '训练',
        aihub: 'AI 中台',
      },
      domain: {
        kg: '知识图谱',
        training: '训练',
        annotation: '标注',
      },
      col: {
        title: '任务',
        source: '来源',
        type: '类型',
        status: '状态',
        progress: '进度',
        createdAt: '创建时间',
        actions: '操作',
      },
      action: {
        detail: '详情',
        close: '收起',
      },
      op: {
        cancel: '停止',
        pause: '暂停',
        resume: '恢复',
        retry: '重试',
      },
      warning: {
        OWNER_FILTER_UNAVAILABLE: '「只看我的」暂不可用（归属映射未就绪），已返回全部任务',
        ANNOTATION_PAGING_EXCLUDED: '翻页时不含标注任务（跨源分页限制）',
      },
    },
    portal: {
      embedded: '门户内',
      empty: '该中心暂无二级功能入口。',
    },
  },
};
