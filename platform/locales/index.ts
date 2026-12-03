export type Lang = 'kk'|'ru'|'en';
export function tr(lang:Lang, kk:string, ru:string, en:string) {
  return {kk,ru,en}[lang];
}
