import { Routes } from '@/constants/routes';
import KgLayout from '@/ee/features/kg/layout';

/**
 * 「开发」知识图谱专区：复用 kg 布局与页面，页签前缀改为 /dev/kg。
 */
export default function DevKgZone() {
  return <KgLayout basePath={Routes.DevKg} />;
}
