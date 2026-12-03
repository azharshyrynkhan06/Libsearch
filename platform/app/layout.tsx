import type { Metadata } from 'next';
import './site.css';
export const metadata:Metadata={
  metadataBase:process.env.APP_ORIGIN?new URL(process.env.APP_ORIGIN):undefined,
  title:{default:'LibSearch — Кітап әлеміне жол аш',template:'%s | LibSearch'},
  description:'Кітапхана каталогынан кітап іздеу, ортақ қорды тексеру және онлайн брондау.',
  openGraph:{title:'LibSearch',description:'Кітап іздеу және брондау жүйесі',images:['/library.jpg']},
  icons:{icon:'/mark.svg'},
};
export default function Layout({ children }:Readonly<{children:React.ReactNode}>) {
  return <html lang="kk" suppressHydrationWarning><body>{children}</body></html>;
}
