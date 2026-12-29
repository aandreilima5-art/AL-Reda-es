import 'server-only';
import {cache} from 'react';
import {unstable_cache} from 'next/cache';
import {createClient} from '@supabase/supabase-js';
import {DEFAULT_DESIGN,type Design,type Banner,type BrandConfig} from './platform-design';
import type {BrandKind} from './application-brand';
const read=unstable_cache(async()=>{
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
 if(!url||!key)return {design:DEFAULT_DESIGN,banners:[] as Banner[]};
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 const [a,b]=await Promise.all([db.from('platform_brand_content').select('brand,config'),db.from('platform_home_banners').select('*').eq('published',true).order('sort_order').order('id').limit(100)]);
 if(a.error||b.error)throw new Error('Configuração pública indisponível');
 const design:Design={...DEFAULT_DESIGN};for(const row of a.data||[]){if(row.brand==='redacao'||row.brand==='mentoria')design[row.brand as BrandKind]=row.config as BrandConfig;}
 return {design,banners:(b.data||[]) as Banner[]};
},['platform-public-design-v1'],{revalidate:30,tags:['platform-public-design']});
export const getPublicDesign=cache(async()=>{try{return await read();}catch{return {design:DEFAULT_DESIGN,banners:[] as Banner[]};}});
