import { useOutletContext } from 'react-router';

import type { Me } from '@/services/uid/api';

/** 读取门户布局注入的 /api/me 结果。 */
export function useMe(): Me {
  return useOutletContext<Me>();
}
