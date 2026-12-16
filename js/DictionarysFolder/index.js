// Реестр словарей. Добавляйте сюда новые импорты.
import { russianKeywords as decryptoEn_Ru, englishKeywords as decryptoEn_En } from './00_Dictionary_Decripto_En.js';
import { russianKeywords as codenamesGagaRu, englishKeywords as codenamesGagaEn } from './01_Dictionary_Codenames_GaGaGames_Ru.js';
import { russianKeywords as codenamesRu, englishKeywords as codenamesEn } from './02_Dictionary_Codenames_En.js';
import { russianKeywords as codenamesDuetRu, englishKeywords as codenamesDuetEn } from './03_Dictionary_Codenames_Duet_En.js';
import { russianKeywords as codenamesUndercoverRURu, englishKeywords as codenamesUndercoverRUEn } from './04_Dictionary_Codenames_Undercover_Ru.js';
import { russianKeywords as codenamesUndercoverENRu, englishKeywords as codenamesUndercoverENEn } from './05_Dictionary_Codenames_Undercover_En.js';
import { russianKeywords as pardRu, englishKeywords as pardEn } from './06_Dictionary_Pard_Ru.js';
import { russianKeywords as vpupkinRu, englishKeywords as vpupkinEn } from './07_Dictionary_vpupkin_Ru.js'; 
import { russianKeywords as ivanZavorinRu, englishKeywords as ivanZavorinEn } from './08_Dictionary_IvanZavorin_Ru.js';
import { russianKeywords as deNullRURu, englishKeywords as deNullRUEn } from './09_Dictionary_deNull_Ru.js'; 
import { russianKeywords as deNull18Ru, englishKeywords as deNull18En } from './10_Dictionary_deNull_18_Ru.js';
import { russianKeywords as deNullEnRu, englishKeywords as deNullEnEn } from './11_Dictionary_deNull_En.js';
import { russianKeywords as deNull18EnRu, englishKeywords as deNull18EnEn } from './12_Dictionary_deNull_18_En.js';
import { russianKeywords as esperantoRu, englishKeywords as esperantoEn } from './13_Dictionary_Esperanto.js';
import { russianKeywords as doodleDashRu, englishKeywords as doodleDasheEn} from './14_Dictionary_DoodleDash_Ru.js';
import { russianKeywords as justOneRu, englishKeywords as justOneEn } from './15_Dictionary_JustOne.js';
import { russianKeywords as soCloverRu, englishKeywords as soCloverEn } from './16_Dictionary_SoClover_En.js';
import { russianKeywords as lowInkRu, englishKeywords as lowInkEn } from './17_Dictionary_LowInk_Ru.js';

/**
 * Хелпер для склонения слов (слово/слова/слов или word/words)
 */
const getWordForm = (count, lang) => {
  if (lang === 'ru') {
    const mod10 = count % 10;
    const mod100 = count % 100;
    if (mod10 === 1 && mod100 !== 11) return 'слово';
    if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return 'слова';
    return 'слов';
  }
  return count === 1 ? 'word' : 'words';
};

/**
 * Фабрика для создания объекта словаря. 
 * Автоматически считает количество слов и генерирует локализованные описания.
 */
const defineDictionary = ({ id, nameRU, nameEN, descRU, descEN, keywordsRU, keywordsEN, category = 'base' }) => {
  const count = Math.min(keywordsRU.length, keywordsEN.length);
  
  return {
    id,
    category,
    nameRU,
    nameEN,
    descriptionRu: `${descRU} (${count} ${getWordForm(count, 'ru')})`,
    descriptionEn: `${descEN} (${count} ${getWordForm(count, 'en')})`,
    keywords: {
      ru: keywordsRU,
      en: keywordsEN
    },
    checked: true
  };
};
export const allDictionaries = [
  defineDictionary({
    id: 'decrypto_base_en_set',
    category: 'decrypto',
    nameRU: 'Декодер: Базовый',
    nameEN: 'Decrypto: Base',
    descRU: 'Стандартный набор из оригинальной игры',
    descEN: 'Standard set from the original game',
    keywordsRU: decryptoEn_Ru,
    keywordsEN: decryptoEn_En
  }),
  defineDictionary({
    id: 'codenames_base_ru_set',
    category: 'codenames',
    nameRU: 'Codenames: GaGa Games',
    nameEN: 'Codenames: GaGa Games',
    descRU: 'Стандартный набор из русской локализации',
    descEN: 'Standard set from the Russian localization',
    keywordsRU: codenamesGagaRu,
    keywordsEN: codenamesGagaEn
  }),
  defineDictionary({
    id: 'codenames_base_en_set',
    category: 'codenames',
    nameRU: 'Codenames: Оригинал',
    nameEN: 'Codenames: Original',
    descRU: 'Базовый набор слов на английском',
    descEN: 'Base English word set',
    keywordsRU: codenamesRu,
    keywordsEN: codenamesEn
  }),
  defineDictionary({
    id: 'codenames_duet_set',
    category: 'codenames',
    nameRU: 'Codenames: Дуэт',
    nameEN: 'Codenames: Duet',
    descRU: 'Набор слов из версии "Дуэт"',
    descEN: 'Word set from the Duet version',
    keywordsRU: codenamesDuetRu,
    keywordsEN: codenamesDuetEn
  }),
  defineDictionary({
    id: 'codenames_undercover_ru',
    category: 'codenames',
    nameRU: 'Codenames: Undercover (RU)',
    nameEN: 'Codenames: Undercover (RU)',
    descRU: 'Версия 18+ из русской локализации',
    descEN: 'Adult version from the Russian localization',
    keywordsRU: codenamesUndercoverRURu,
    keywordsEN: codenamesUndercoverRUEn
  }),
  defineDictionary({
    id: 'codenames_undercover_en',
    category: 'codenames',
    nameRU: 'Codenames: Undercover (EN)',
    nameEN: 'Codenames: Undercover (EN)',
    descRU: 'Оригинальная версия 18+',
    descEN: 'Original adult version',
    keywordsRU: codenamesUndercoverENRu,
    keywordsEN: codenamesUndercoverENEn
  }),
  defineDictionary({
    id: 'pard_set',
    category: 'custom',
    nameRU: 'Словарь от Pard',
    nameEN: 'Pard Dictionary',
    descRU: 'Авторский набор слов (Pard)',
    descEN: 'Custom word set by Pard',
    keywordsRU: pardRu,
    keywordsEN: pardEn
  }),
  defineDictionary({
    id: 'vpupkin_set',
    category: 'custom',
    nameRU: 'Словарь от vpupkin',
    nameEN: 'vpupkin Dictionary',
    descRU: 'Пользовательский набор слов (vpupkin)',
    descEN: 'Custom word set by vpupkin',
    keywordsRU: vpupkinRu,
    keywordsEN: vpupkinEn
  }),
  defineDictionary({
    id: 'ivan_zavorin_ru_set',
    category: 'custom',
    nameRU: 'Словарь от Ивана Заворина 18+ рус.',
    nameEN: 'Dictionary by Ivan Zavorin 18+ Ru',
    descRU: 'Русский набор от Ивана Заворина 18+',
    descEN: 'Russian set by Ivan Zavorin 18+',
    keywordsRU: ivanZavorinRu,
    keywordsEN: ivanZavorinEn
  }),
  defineDictionary({
    id: 'de_null_ru_set',
    category: 'custom',
    nameRU: 'Словарь от deNULL рус.',
    nameEN: 'Dictionary by deNULL Ru',
    descRU: 'Русский набор от deNULL',
    descEN: 'Russian set by deNULL',
    keywordsRU: deNullRURu,
    keywordsEN: deNullRUEn
  }),
  defineDictionary({
    id: 'de_null_18_ru_set',
    category: 'custom',
    nameRU: 'Словарь от deNULL 18+ рус.',
    nameEN: 'Dictionary by deNULL 18+ Ru',
    descRU: 'Русский набор от deNULL 18+',
    descEN: 'Russian set by deNULL 18+',
    keywordsRU: deNull18Ru,
    keywordsEN: deNull18En
  }),
  defineDictionary({
    id: 'de_null_en_set',
    category: 'custom',
    nameRU: 'Словарь от deNULL англ.',
    nameEN: 'Dictionary by deNULL En',
    descRU: 'Английский набор от deNULL',
    descEN: 'English set by deNULL',
    keywordsRU: deNullEnRu,
    keywordsEN: deNullEnEn
  }),
  defineDictionary({
    id: 'de_null_18_en_set',
    category: 'custom',
    nameRU: 'Словарь от deNULL 18+ англ.',
    nameEN: 'Dictionary by deNULL 18+ En',
    descRU: 'Английский набор от deNULL 18+',
    descEN: 'English set by deNULL 18+',
    keywordsRU: deNull18EnRu,
    keywordsEN: deNull18EnEn
  }),
  defineDictionary({
    id: 'custom_esperanto_set',
    category: 'custom',
    nameRU: 'Словарь на эсперанто',
    nameEN: 'Esperanto Dictionary',
    descRU: 'Пользовательский набор слов на эсперанто',
    descEN: 'Custom word set in Esperanto',
    keywordsRU: esperantoRu,
    keywordsEN: esperantoEn
  }),
  defineDictionary({
    id: 'doodle_dash_ru_set',
    category: 'doodle_dash',
    nameRU: 'Скоростные каракули: Оригинал',
    nameEN: 'Doodle Dash: Original',
    descRU: 'Стандартный набор из русской локализации',
    descEN: 'Standard set from the Russian localization',
    keywordsRU: doodleDashRu,
    keywordsEN: doodleDasheEn
  }),
  defineDictionary({
    id: 'just_one_ru_set',
    category: 'just_one',
    nameRU: 'Намёк понял: Оригинал',
    nameEN: 'Just One: Original',
    descRU: 'Стандартный набор из русской локализации',
    descEN: 'Standard set from the Russian localization',
    keywordsRU: justOneRu,
    keywordsEN: justOneEn
  }),
  defineDictionary({
    id: 'so_clover_en_set',
    category: 'so_clover',
    nameRU: 'So Clover!: Оригинал',
    nameEN: 'So Clover!: Original',
    descRU: 'Стандартный набор из английской локализации',
    descEN: 'Standard set from the English localization',
    keywordsRU: soCloverRu,
    keywordsEN: soCloverEn
  }),
  defineDictionary({
    id: 'low_ink_ru_set',
    category: 'low_ink',
    nameRU: 'Призрачные чернила: Оригинал',
    nameEN: 'Low Ink: Original',
    descRU: 'Стандартный набор из русской локализации',
    descEN: 'Standard set from the Russian localization',
    keywordsRU: lowInkRu,
    keywordsEN: lowInkEn
  })  
];
