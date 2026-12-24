import type { ComponentType } from 'react';
import { lazyByLocale } from '../i18n/localeFiles';
import type { SiteConfig } from '../types';

/**
 * 法律頁面（草稿，上線前請由律師審閱）。每種語言一份完整的文章（legal/ 底下），只下載目前語言的那一份。
 * 以中文版為準；改中文時其他語言要一起改（legal/legal.test.ts 會比對編號、連結與儲存的 key）。
 */
type Prose = { default: ComponentType<{ config: SiteConfig }> };

export const AboutPage = lazyByLocale(import.meta.glob<Prose>('./legal/About.*.tsx'));
export const TermsPage = lazyByLocale(import.meta.glob<Prose>('./legal/Terms.*.tsx'));
export const PrivacyPage = lazyByLocale(import.meta.glob<Prose>('./legal/Privacy.*.tsx'));
