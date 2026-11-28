import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

const supported = value => value === 'en' || value === 'zh-Hans';

export async function readProjectLanguage(boards) {
  try {
    const {languagePreference} = JSON.parse(await readFile(join(boards,'language.json'),'utf8'));
    return supported(languagePreference) || languagePreference === 'auto' ? languagePreference : undefined;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

export function boardLocale(board, preference = board.languagePreference) {
  const host = /^en(?:[-_]|$)/i.test(board.hostLocaleHint || '') ? 'en' :
    /^zh(?:[-_]|$)/i.test(board.hostLocaleHint || '') ? 'zh-Hans' : undefined;
  return [preference,board.resolvedLocale,host,board.contentLocale].find(supported) || 'zh-Hans';
}

export function decisionDisplayText(board, node, locale = boardLocale(board)) {
  const translations = board.translations?.[locale] || {};
  if (translations[node.text]) return translations[node.text];
  const parts = node.parts;
  if (parts?.length && parts.join('＋') === node.text && parts.every(part=>translations[part])) {
    return parts.map(part=>translations[part]).join(locale==='en'?' + ':'＋');
  }
  return node.text;
}
