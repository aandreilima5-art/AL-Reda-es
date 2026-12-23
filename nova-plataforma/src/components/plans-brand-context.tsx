"use client";
import {createContext,useContext,useState,type ReactNode} from "react";
import type {BrandKind} from "@/lib/application-brand";
const PlansBrandContext=createContext<{mode:BrandKind;setMode:(mode:BrandKind)=>void}|null>(null);
export function PlansBrandProvider({children}:{children:ReactNode}){
 const [mode,setMode]=useState<BrandKind>("redacao");
 return <PlansBrandContext.Provider value={{mode,setMode}}>{children}</PlansBrandContext.Provider>;
}
export function usePlansBrand(){return useContext(PlansBrandContext);}
