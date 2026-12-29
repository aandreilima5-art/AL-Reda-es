import Link from 'next/link';
import {redirect} from 'next/navigation';
import {createSupabaseServerClient,getRequestUser} from '@/lib/supabase/server';
import {getRequestRoleProfile} from '@/lib/workspace-context';
import {getPublicDesign} from '@/lib/platform-design-server';
import {getPublicTestimonials} from '@/lib/public-content';
import {initialHome,normalizeHome} from '@/lib/home-layout';
import type {BrandConfig} from '@/lib/platform-design';
import HomeEditor from './editor';

export default async function HomeEditorPage({searchParams}:{searchParams:Promise<{marca?:string}>}){
 const user=await getRequestUser();if(!user)redirect('/login');
 const role=await getRequestRoleProfile(user.id);if(role?.role!=='admin')redirect('/');
 const params=await searchParams,brand=params.marca==='mentoria'?'mentoria':'redacao';
 const db=await createSupabaseServerClient();
 const [{data,error},{banners},reviews,homeMedia,bannerMedia]=await Promise.all([db.from('platform_brand_content').select('config').eq('brand',brand).single(),getPublicDesign(),getPublicTestimonials(),db.storage.from('platform-design').list('home/'+brand,{limit:1000}),db.storage.from('platform-design').list('banners',{limit:1000})]);
 if(error||!data)return <main className="mx-auto max-w-4xl p-8"><Link href="/admin/personalizacao">← Personalização</Link><p className="mt-5" role="alert">Não foi possível carregar a página. Tente novamente antes de editar.</p></main>;
 const config:BrandConfig=data.config||{};
 const template=initialHome(brand,config),layout=config.home?normalizeHome(config.home,brand,config):template;
 return <main className="mx-auto max-w-[1700px] space-y-5 px-3 py-6 sm:px-6">
  <header className="flex flex-wrap items-center justify-between gap-3"><div><Link href="/admin/personalizacao" className="text-sm text-[var(--rsa-link)]">← Personalização e configurações</Link><h1 className="mt-2 text-2xl font-bold sm:text-3xl">Editor da página inicial</h1></div><Link target="_blank" href={brand==='mentoria'?'/mentoria':'/'} className="rounded-xl border border-[var(--rsa-line)] px-4 py-2 text-sm font-semibold">Abrir página publicada ↗</Link></header>
  <HomeEditor key={brand} brand={brand} initial={layout} template={template} customized={!!config.home} banners={banners} reviews={reviews} media={[...(homeMedia.data||[]).filter(x=>/\.(png|webp|jpg)$/.test(x.name)).map(x=>'home/'+brand+'/'+x.name),...(bannerMedia.data||[]).filter(x=>/\.(png|webp|jpg)$/.test(x.name)).map(x=>'banners/'+x.name)]}/>
 </main>;
}
