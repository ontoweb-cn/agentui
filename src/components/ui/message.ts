import { ExternalToast, toast } from 'sonner';

// U1（ui-audit 2026-12-11）提示条统一口径：位置全站 top-center（唯一挂载
// GlobalToaster），时长成功/信息 2.5s、错误 4s（错误文案更长需留读，沿用原
// notification 通道口径；sonner 默认时长即 4000ms，直接 toast.error 天然合规）。
const configuration: ExternalToast = { duration: 2500, position: 'top-center' };
const errorConfiguration: ExternalToast = {
  ...configuration,
  duration: 4000,
};

type MessageOptions = {
  message: string;
  description?: string;
  duration?: number;
};

const message = {
  success: (msg: string) => {
    toast.success(msg, configuration);
  },
  error: (msg: string | MessageOptions, data?: ExternalToast) => {
    let messageText: string;
    let options: ExternalToast = { ...errorConfiguration };

    if (typeof msg === 'object') {
      // Object-style call: message.error({ message: '...', description: '...', duration: 3 })
      messageText = msg.message;
      if (msg.description) {
        messageText += `\n${msg.description}`;
      }
      if (msg.duration !== undefined) {
        options.duration = msg.duration * 1000; // Convert to milliseconds
      }
    } else {
      // String-style call: message.error('text', { description: '...' })
      messageText = msg;
      if (data?.description) {
        messageText += `\n${data.description}`;
      }
      options = { ...options, ...data };
    }

    toast.error(messageText, options);
  },
  warning: (msg: string) => {
    toast.warning(msg, configuration);
  },
  info: (msg: string) => {
    toast.info(msg, configuration);
  },
};
export default message;
