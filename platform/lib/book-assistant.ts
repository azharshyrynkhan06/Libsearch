import { catalog } from './catalog';

const topics: [string,RegExp][] = [
  ['Балалар әдебиеті', /балалар|балаға|ертегі|детск|сказк|children|kids|fairy/iu],
  ['Қазақ әдебиеті', /қазақ әдебиет|қазақша|казахск|kazakh/iu],
  ['Тарих', /тарих|истори|history|historical/iu],
  ['Фантастика', /фантастик|science fiction|sci-fi/iu],
  ['Детектив', /детектив|detective|mystery/iu],
  ['Ақпараттық технологиялар', /бағдарламалау|программирован|programming|coding/iu],
];

const filler = new Set('маған мен кітап кітаптар кітапты ұсын ұсыныңыз ұсыншы берші беріңіз туралы бойынша керек қандай іздеп жүрмін хочу мне книгу книги книжку посоветуй порекомендуй подбери про об пожалуйста ищу recommend suggest find me some a an the book books about please i want would like to read'.split(' '));

export async function recommendBooks(question:string) {
  const category = topics.find(([,pattern])=>pattern.test(question))?.[0];
  const available = /бос дана|қолда бар|в наличии|available/iu.test(question);
  const keywords = question.replace(/бос дана|қолда бар|в наличии|available/giu,'').match(/[\p{L}\p{N}]+/gu)
    ?.filter(word=>!filler.has(word.toLowerCase())).slice(0,8).join(' ') ?? '';
  const params = new URLSearchParams();
  if (available) params.set('availability','yes');
  if (category) params.set('category',category);
  else if (keywords) params.set('q',keywords);
  else params.set('sort','popular');

  const {items} = await catalog(params,6);
  return items.map(book=>({
    slug:book.slug,title:book.title,author:book.author,available:book._count.copies,
  }));
}
