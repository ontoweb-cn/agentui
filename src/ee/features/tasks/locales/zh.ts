// 任务中心词条（2026-12-10 自 models/locales 迁入 tasks 模块）。
// 命名空间保持 models.tasks.*（页面 t() 调用不变）；经本模块 manifest 的
// i18n.lazy 深合并进 translation，与 models 模块词条互不覆盖。

export default {
  models: {
      tasks: {
        title: '任务中心',
        subtitle: '知识图谱、训练与标注任务的统一视图（可查看、可停止）',
        confirm: {
          // 停止为破坏性操作（镜像仓 d896888 移植）：先确认再执行
          cancel: '确定停止该任务？停止后不可恢复。',
        },
        stats: {
          title: '任务统计',
          name: '名称',
          total: '合计',
          bySource: '按来源',
          byDomain: '按业务域',
          empty: '该窗口内暂无任务',
          loading: '正在加载统计…',
          refresh: '刷新统计',
          hint: '统计基于镜像表内任务的更新时间窗口聚合，非上游实时数据。',
          window: {
            '30m': '30 分钟',
            '24h': '24 小时',
            '7d': '7 天',
          },
        },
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
          OWNER_FILTER_UNAVAILABLE:
            '「只看我的」暂不可用（归属映射未就绪），已返回全部任务',
          ANNOTATION_PAGING_EXCLUDED: '翻页时不含标注任务（跨源分页限制）',
        },
      },
  },
};
