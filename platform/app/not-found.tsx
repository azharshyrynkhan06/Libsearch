import Link from 'next/link';
export default function NotFound(){
  return <main className="wrap measure empty"><h1>Бет табылмады</h1><p>Іздеген кітапты каталогтан іздеп көр.</p><Link className="button" href="/catalog">Каталогты ашу</Link></main>;
}
