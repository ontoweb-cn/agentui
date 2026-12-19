import { confirmDialog } from '@/components/ui/confirm-dialog';
import DOMPurify from 'dompurify';
import { isEmpty } from 'lodash';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigatePage } from './logic-hooks/navigate-hooks';

// 只看默认嵌入模型：建库与解析不消费 LLM，LLM 缺失不应拦建库
// （pyexit-ledger D-PLB-02——此前公共租户 llm_id 为空导致每个成员建库必弹）。
export const useWarnEmptyModel = (
  showEmptyModelWarn: boolean,
  embdId?: string,
  loading?: boolean,
) => {
  const { t } = useTranslation();
  const warnedRef = useRef(false);
  const { navigateToModelSetting } = useNavigatePage();

  useEffect(() => {
    if (
      showEmptyModelWarn &&
      !warnedRef.current &&
      !loading &&
      typeof embdId === 'string' &&
      isEmpty(embdId)
    ) {
      warnedRef.current = true;
      confirmDialog({
        title: t('common.warn'),
        content: (
          <div
            dangerouslySetInnerHTML={{
              __html: DOMPurify.sanitize(t('setting.modelProvidersWarn')),
            }}
          ></div>
        ),
        showCancel: false,
      }).then((ok) => {
        if (ok) {
          navigateToModelSetting();
        }
      });
    }
  }, [showEmptyModelWarn, embdId, loading, navigateToModelSetting, t]);
};
