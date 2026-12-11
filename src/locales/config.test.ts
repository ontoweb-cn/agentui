// spec-013 P1-8: locales/config.ts 测试
// 覆盖 mapBrowserLanguage、updateDocumentLocale、RTL_LANGUAGES

import { LanguageAbbreviation } from '@/constants/common';
import dayjs from 'dayjs';
import 'dayjs/locale/ja';
import 'dayjs/locale/pt-br';
import 'dayjs/locale/zh-cn';
import 'dayjs/locale/zh-tw';
import ar from './ar';
import bg from './bg';
import de from './de';
import en from './en';
import es from './es';
import fr from './fr';
import id from './id';
// 注意:it 是 jest 全局函数,意大利语包必须别名导入,否则会遮蔽 it()
import {
  mapBrowserLanguage,
  RTL_LANGUAGES,
  updateDocumentLocale,
} from './config';
import itLocale from './it';
import ja from './ja';
import ko from './ko';
import ptBr from './pt-br';
import ru from './ru';
import tr from './tr';
import vi from './vi';
import zh from './zh';
import zhTraditional from './zh-traditional';

describe('locales/config', () => {
  describe('RTL_LANGUAGES', () => {
    it('包含阿拉伯语、希伯来语、波斯语、乌尔都语', () => {
      expect(RTL_LANGUAGES).toContain('ar');
      expect(RTL_LANGUAGES).toContain('he');
      expect(RTL_LANGUAGES).toContain('fa');
      expect(RTL_LANGUAGES).toContain('ur');
    });
  });

  describe('mapBrowserLanguage', () => {
    it('简体中文 zh-CN → zh-Hans', () => {
      expect(mapBrowserLanguage('zh-CN')).toBe(LanguageAbbreviation.Zh);
    });

    it('简体中文 zh-Hans → zh-Hans', () => {
      expect(mapBrowserLanguage('zh-Hans')).toBe(LanguageAbbreviation.Zh);
    });

    it('简体中文 zh → zh-Hans', () => {
      expect(mapBrowserLanguage('zh')).toBe(LanguageAbbreviation.Zh);
    });

    it('简体中文 zh-SG → zh-Hans', () => {
      expect(mapBrowserLanguage('zh-SG')).toBe(LanguageAbbreviation.Zh);
    });

    it('繁体中文 zh-TW → zh-Hant', () => {
      expect(mapBrowserLanguage('zh-TW')).toBe(
        LanguageAbbreviation.ZhTraditional,
      );
    });

    it('繁体中文 zh-Hant → zh-Hant', () => {
      expect(mapBrowserLanguage('zh-Hant')).toBe(
        LanguageAbbreviation.ZhTraditional,
      );
    });

    it('繁体中文 zh-HK → zh-Hant', () => {
      expect(mapBrowserLanguage('zh-HK')).toBe(
        LanguageAbbreviation.ZhTraditional,
      );
    });

    it('繁体中文 zh-MO → zh-Hant', () => {
      expect(mapBrowserLanguage('zh-MO')).toBe(
        LanguageAbbreviation.ZhTraditional,
      );
    });

    it('大小写不敏感:zh-cn → zh-Hans', () => {
      expect(mapBrowserLanguage('zh-cn')).toBe(LanguageAbbreviation.Zh);
    });

    it('大小写不敏感:zh-tw → zh-Hant', () => {
      expect(mapBrowserLanguage('zh-tw')).toBe(
        LanguageAbbreviation.ZhTraditional,
      );
    });

    it('pt-BR 大小写不敏感匹配', () => {
      expect(mapBrowserLanguage('pt-BR')).toBe(LanguageAbbreviation.PtBr);
      expect(mapBrowserLanguage('pt-br')).toBe(LanguageAbbreviation.PtBr);
    });

    it('pt-PT 不匹配 pt-BR,回退到默认', () => {
      expect(mapBrowserLanguage('pt-PT')).toBe(LanguageAbbreviation.En);
    });

    it('en → en', () => {
      expect(mapBrowserLanguage('en')).toBe(LanguageAbbreviation.En);
    });

    it('en-US → en', () => {
      expect(mapBrowserLanguage('en-US')).toBe(LanguageAbbreviation.En);
    });

    it('ja → ja', () => {
      expect(mapBrowserLanguage('ja')).toBe(LanguageAbbreviation.Ja);
    });

    it('ja-JP → ja', () => {
      expect(mapBrowserLanguage('ja-JP')).toBe(LanguageAbbreviation.Ja);
    });

    it('ar → ar', () => {
      expect(mapBrowserLanguage('ar')).toBe(LanguageAbbreviation.Ar);
    });

    it('ar-SA → ar', () => {
      expect(mapBrowserLanguage('ar-SA')).toBe(LanguageAbbreviation.Ar);
    });

    it('未知语言回退到默认 (en)', () => {
      expect(mapBrowserLanguage('xx-XX')).toBe(LanguageAbbreviation.En);
    });

    it('空字符串回退到默认 (en)', () => {
      expect(mapBrowserLanguage('')).toBe(LanguageAbbreviation.En);
    });

    it('null/undefined 安全处理', () => {
      expect(mapBrowserLanguage(null as unknown as string)).toBe(
        LanguageAbbreviation.En,
      );
      expect(mapBrowserLanguage(undefined as unknown as string)).toBe(
        LanguageAbbreviation.En,
      );
    });
  });

  describe('updateDocumentLocale', () => {
    beforeEach(() => {
      document.documentElement.lang = '';
      document.documentElement.dir = '';
    });

    it('设置 document lang 属性', () => {
      updateDocumentLocale('ja');
      expect(document.documentElement.lang).toBe('ja');
    });

    it('LTR 语言设置 dir=ltr', () => {
      updateDocumentLocale('en');
      expect(document.documentElement.dir).toBe('ltr');
    });

    it('RTL 语言 ar 设置 dir=rtl', () => {
      updateDocumentLocale('ar');
      expect(document.documentElement.dir).toBe('rtl');
    });

    it('RTL 语言 he 设置 dir=rtl', () => {
      updateDocumentLocale('he');
      expect(document.documentElement.dir).toBe('rtl');
    });

    it('RTL 语言 fa 设置 dir=rtl', () => {
      updateDocumentLocale('fa');
      expect(document.documentElement.dir).toBe('rtl');
    });

    it('RTL 语言 ur 设置 dir=rtl', () => {
      updateDocumentLocale('ur');
      expect(document.documentElement.dir).toBe('rtl');
    });

    it('zh-Hans 不是 RTL', () => {
      updateDocumentLocale('zh-Hans');
      expect(document.documentElement.dir).toBe('ltr');
    });

    it('dayjs locale 映射:zh-Hans → zh-cn', () => {
      updateDocumentLocale('zh-Hans');
      expect(dayjs.locale()).toBe('zh-cn');
    });

    it('dayjs locale 映射:zh-Hant → zh-tw', () => {
      updateDocumentLocale('zh-Hant');
      expect(dayjs.locale()).toBe('zh-tw');
    });

    it('dayjs locale 映射:pt-BR → pt-br', () => {
      updateDocumentLocale('pt-BR');
      expect(dayjs.locale()).toBe('pt-br');
    });

    it('dayjs locale 无映射时直接使用语言代码', () => {
      updateDocumentLocale('ja');
      expect(dayjs.locale()).toBe('ja');
    });

    it('en 恢复为 LTR', () => {
      // 先设置为 RTL
      updateDocumentLocale('ar');
      expect(document.documentElement.dir).toBe('rtl');
      // 再切换回 en
      updateDocumentLocale('en');
      expect(document.documentElement.dir).toBe('ltr');
    });
  });
});

// 外观面板词条一致性:16 个语言包都必须有完整 skin.*,否则会静默回退英文
// (D-06 曾只有 zh/en 有词条,补完后再无回归网)。
describe('外观面板词条一致性', () => {
  type LocaleModule = { translation: { skin?: Record<string, unknown> } };

  const LOCALES = {
    ar,
    bg,
    de,
    en,
    es,
    fr,
    id,
    it: itLocale,
    ja,
    ko,
    'pt-BR': ptBr,
    ru,
    tr,
    vi,
    zh,
    'zh-Hant': zhTraditional,
  } as unknown as Record<string, LocaleModule>;

  const REQUIRED_KEYS = [
    'title',
    'mode',
    'skins',
    'light',
    'dark',
    'system',
    'lightOnly',
    'darkOnly',
    'previewing',
    'previewHint',
  ];

  it.each(Object.entries(LOCALES))(
    '%s 含完整且非空的 skin 词条',
    (lang, mod) => {
      const skin = mod.translation.skin;

      expect(skin).toBeDefined();
      const missing = REQUIRED_KEYS.filter((key) => {
        const value = skin?.[key];
        return typeof value !== 'string' || value.trim() === '';
      });
      expect({ lang, missing }).toEqual({ lang, missing: [] });
    },
  );
});
