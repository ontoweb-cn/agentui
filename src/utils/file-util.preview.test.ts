// 4.4.28：HTML 预览改用无脚本沙箱 iframe，不再 blob URL 同源导航。
jest.mock('@/services/file-manager-service', () => ({
  __esModule: true,
  default: {
    getDocumentFile: jest.fn(),
    getFile: jest.fn(),
  },
}));

import fileManagerService from '@/services/file-manager-service';
import { previewHtmlFile } from './file-util';

describe('previewHtmlFile（4.4.28 预览 XSS）', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
    jest.restoreAllMocks();
  });

  it('创建 sandbox="" iframe 并用 srcdoc 渲染；不创建 blob URL、不点击链接', async () => {
    (fileManagerService.getDocumentFile as jest.Mock).mockResolvedValue({
      data: new Blob(['<h1>hi</h1><script>window.__xss=1</script>'], {
        type: 'text/html',
      }),
    });
    const createObjectURL = jest.fn();
    const origCreate = URL.createObjectURL;
    Object.defineProperty(URL, 'createObjectURL', {
      value: createObjectURL,
      writable: true,
      configurable: true,
    });
    const clickSpy = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    await previewHtmlFile('doc-1', 'document');

    expect(createObjectURL).not.toHaveBeenCalled();
    expect(clickSpy).not.toHaveBeenCalled();

    const iframe = document.getElementById(
      'html-document-preview-frame',
    ) as HTMLIFrameElement | null;
    expect(iframe).not.toBeNull();
    expect(iframe!.getAttribute('sandbox')).toBe('');
    expect(iframe!.getAttribute('sandbox')).not.toContain('allow-scripts');
    expect(iframe!.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(iframe!.srcdoc).toContain('<h1>hi</h1>');
    expect(iframe!.srcdoc).toContain('window.__xss=1');

    Object.defineProperty(URL, 'createObjectURL', {
      value: origCreate,
      writable: true,
      configurable: true,
    });
  });
});
