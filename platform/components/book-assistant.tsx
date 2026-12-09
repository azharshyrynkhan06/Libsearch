'use client';

import Link from 'next/link';
import { Sparkles, X } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import type { T } from '@/locales';

type Suggestion = {slug:string;title:string;author:string;available:number};

export function BookAssistant({t}:{t:T}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [question,setQuestion] = useState('');
  const [results,setResults] = useState<Suggestion[] | null>(null);
  const [busy,setBusy] = useState(false);
  const [failed,setFailed] = useState(false);
  const title = t('Кітап көмекшісі','Книжный помощник','Book assistant');

  async function ask(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!question.trim() || busy) return;
    setBusy(true);
    setFailed(false);
    setResults(null);
    try {
      const response = await fetch('/api/book-assistant?'+new URLSearchParams({q:question.trim()}),{signal:AbortSignal.timeout(10000)});
      if (!response.ok) throw new Error('Lookup failed');
      const {data} = await response.json() as {data:Suggestion[]};
      setResults(data);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="button outline" onClick={()=>dialog.current?.showModal()}><Sparkles size={17}/>{title}</button>
    <dialog ref={dialog} className="book-assistant" aria-labelledby="book-assistant-title">
      <div className="book-assistant-heading">
        <h2 id="book-assistant-title">{title}</h2>
        <button type="button" className="icon" onClick={()=>dialog.current?.close()} aria-label={t('Жабу','Закрыть','Close')}><X size={20}/></button>
      </div>
      <form onSubmit={ask}>
        <label>{t('Қандай кітап іздеп жүрсің?','Какую книгу вы ищете?','What would you like to read?')}
          <input value={question} onChange={event=>setQuestion(event.target.value)} maxLength={160} required placeholder={t('Мысалы, маған тарих туралы кітап ұсын','Например, посоветуй книгу по истории','For example, recommend a history book')}/>
        </label>
        <button className="button" disabled={busy || !question.trim()}>{t('Кітап ұсыну','Подобрать книги','Suggest books')}</button>
      </form>
      <div aria-live="polite" aria-busy={busy}>
        {busy && <p>{t('Каталогтан іздеп жатырмын…','Ищу в каталоге…','Searching the catalogue…')}</p>}
        {failed && <p>{t('Іздеу сәтсіз аяқталды. Қайта байқап көр.','Поиск не удался. Попробуйте ещё раз.','The search failed. Try again.')}</p>}
        {results?.length===0 && <p>{t('Кітап табылмады. Авторын, атауын немесе жанрын жазып көр.','Книги не найдены. Попробуйте указать автора, название или жанр.','No books found. Try an author, title or genre.')}</p>}
        {!!results?.length && <ul>{results.map(book=><li key={book.slug}>
          <Link href={'/books/'+encodeURIComponent(book.slug)} onClick={()=>dialog.current?.close()}>{book.title}</Link>
          <small>{book.author} · {t('Бос дана','Доступно','Available')}: {book.available}</small>
        </li>)}</ul>}
      </div>
    </dialog>
  </>;
}
