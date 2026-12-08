import { useTranslation } from 'react-i18next';

import { AidevopsPortalFrame } from './portal-frame';

/** 「开发 → 机器学习 → 微调任务」：嵌入 aidevops 训练门户的微调作业页。 */
export default function MlFineTunePage() {
  const { t } = useTranslation();

  return (
    <AidevopsPortalFrame
      path="/train/model_finetune_group/portal_finetune"
      title={t('header.finetuneTask')}
      testId="data-ml-finetune"
    />
  );
}
