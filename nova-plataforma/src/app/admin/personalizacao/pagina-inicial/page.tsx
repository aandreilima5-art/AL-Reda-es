import Link from 'next/link';
import {getEditorAdmin} from '@/lib/platform-design-admin';
import {getPublicDesign} from '@/lib/platform-design-server';
import {getPublicTestimonials} from '@/lib/public-content';
import {initialHome,normalizeHome} from '@/lib/home-layout';
import type {BrandConfig} from '@/lib/platform-design';
import HomeEditor from './editor';

// Never cache a session or permission failure as the editor's public HTML.
export const dynamic='force-dynamic';

export default async function HomeEditorPage({searchParams}:{searchParams:Promise<{marca?:string}>}){
 const params=await searchParams,brand=params.marca==='mentoria'?'mentoria':'redacao';
 const admin=await getEditorAdmin();
 if(admin.status!==200)return <main className="mx-auto max-w-4xl space-y-4 p-8"><div data-rsa-page-title="cluster"><h1 className="text-2xl font-bold">Editor da página inicial</h1></div><p role="alert">{admin.error}</p><div className="flex flex-wrap gap-4"><Link href="/login" target="_blank" rel="noreferrer" className="text-[var(--rsa-link)] underline">Abrir login em outra aba</Link><a href={'/admin/personalizacao/pagina-inicial?marca='+brand} className="text-[var(--rsa-link)] underline">Tentar novamente</a></div></main>;
 const db=admin.db;
 const [{data,error},{banners},reviews,homeMedia,bannerMedia]=await Promise.all([db.from('platform_brand_content').select('config').eq('brand',brand).single(),getPublicDesign(),getPublicTestimonials(),db.storage.from('platform-design').list('home/'+brand,{limit:1000}),db.storage.from('platform-design').list('banners',{limit:1000})]);
 if(error||!data)return <main className="mx-auto max-w-4xl p-8"><Link href="/admin/personalizacao">← Personalização</Link><p className="mt-5" role="alert">Não foi possível carregar a página. Tente novamente antes de editar.</p></main>;
 const config:BrandConfig=data.config||{};
 const template=initialHome(brand,config),layout=config.home?normalizeHome(config.home,brand,config):template;
 return <main className="mx-auto max-w-[1700px] space-y-5 px-3 py-6 sm:px-6">
  <header data-rsa-page-title="group" className="flex flex-wrap items-center justify-between gap-3"><div><Link href="/admin/personalizacao" className="text-sm text-[var(--rsa-link)]">← Personalização e configurações</Link><h1 className="mt-2 text-2xl font-bold sm:text-3xl">Editor da página inicial</h1></div><Link target="_blank" href={brand==='mentoria'?'/mentoria':'/'} className="rounded-xl border border-[var(--rsa-line)] px-4 py-2 text-sm font-semibold">Abrir página publicada ↗</Link></header>
  <HomeEditor key={brand} brand={brand} initial={layout} template={template} customized={!!config.home} banners={banners} reviews={reviews} media={[...(homeMedia.data||[]).filter(x=>/\.(png|webp|jpg)$/.test(x.name)).map(x=>'home/'+brand+'/'+x.name),...(bannerMedia.data||[]).filter(x=>/\.(png|webp|jpg)$/.test(x.name)).map(x=>'banners/'+x.name)]}/>
 </main>;
}
