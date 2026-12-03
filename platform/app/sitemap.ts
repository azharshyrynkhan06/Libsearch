import type { MetadataRoute } from 'next';
export default function sitemap():MetadataRoute.Sitemap {
  const base=process.env.APP_ORIGIN;
  return base?['/','/catalog','/about','/contact'].map(path=>({url:new URL(path,base).href})):[];
}
