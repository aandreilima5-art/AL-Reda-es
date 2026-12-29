'use client';
import {createContext,useContext} from 'react';
import {APPLICATION_BRANDS,type BrandKind} from '@/lib/application-brand';
import {DEFAULT_DESIGN,assetUrl,type Design} from '@/lib/platform-design';
const Context=createContext<Design>(DEFAULT_DESIGN);
export function DesignProvider({design,children}:{design:Design;children:React.ReactNode}){return <Context.Provider value={design}>{children}</Context.Provider>;}
export function BrandImage({brand,alt='',className='',width,height}:{brand:BrandKind;alt?:string;className?:string;width?:number;height?:number}){
 const config=useContext(Context)[brand];const fallback=APPLICATION_BRANDS[brand].logoSrc;const light=assetUrl(config.logo_light)||fallback;const dark=assetUrl(config.logo_dark)||light;
 return <><img src={light} alt={alt} width={width} height={height} className={`rsa-brand-light ${className}`}/>{dark!==light&&<img src={dark} alt={alt} width={width} height={height} className={`rsa-brand-dark ${className}`}/>}</>;
}
