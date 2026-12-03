import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Platform } from '@/components/platform';
const labels:Record<string,string> = {
  catalog:'Кітаптар каталогы',books:'Кітап туралы',login:'Кіру',register:'Тіркелу',
  account:'Жеке кабинет',admin:'Басқару панелі',librarian:'Кітапханашы панелі',
  about:'Біз туралы',contact:'Байланыс','reset-password':'Құпиясөзді қалпына келтіру',
};
type Props={params:Promise<{view?:string[]}>};
export async function generateMetadata({params}:Props):Promise<Metadata>{
  const [view]= (await params).view ?? [];
  return {title:labels[view],robots:['admin','librarian','account','login','register','reset-password'].includes(view)?{index:false,follow:false}:undefined};
}
export default async function Page({params}:Props) {
  const [view='home',slug,...rest]=(await params).view??[];
  if (rest.length || (view!=='home' && !labels[view]) || Boolean(slug)!==(view==='books')) notFound();
  return <Platform key={view+'/'+(slug??'')} view={view} slug={slug}/>;
}
