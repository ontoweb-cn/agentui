import { useTranslation } from 'react-i18next';

import { AidevopsPortalFrame } from './portal-frame';

/** 「开发 → 机器学习 → 评估任务」：嵌入 aidevops 训练门户的评估作业页。 */
export default function MlEvaluationPage() {
  const { t } = useTranslation();

  return (
    <AidevopsPortalFrame
      path="/train/model_finetune_group/portal_evaluation"
      title={t('header.evaluationTask')}
      testId="data-ml-evaluation"
    />
  );
}
