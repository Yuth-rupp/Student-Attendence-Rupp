import type { LanguageCode } from '../types/models';
import { en, type TranslationSchema } from './en';
import { km } from './km';

export { en, km };
export type { TranslationSchema };

export const translations: Record<LanguageCode, TranslationSchema> = {
  en,
  km,
};

export type TranslationDict = TranslationSchema;
