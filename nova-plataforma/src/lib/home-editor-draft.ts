import type {BrandKind} from './application-brand';
import {normalizeHome,type HomeLayout} from './home-layout';
import {DEVICES,type Device} from './visual-canvas';

export type EditorSelection={selected:string;slideId:string;layerId:string;device:Device;theme:'light'|'dark'};
export type EditorDraft={base:string;layout:HomeLayout;selection?:EditorSelection;automatic?:boolean};
export function encodeHomeDraft(base:string,layout:HomeLayout,selection:EditorSelection,automatic:boolean){
 return JSON.stringify({base,layout,selection,automatic} satisfies EditorDraft);
}
export function decodeHomeDraft(raw:string,brand:BrandKind):EditorDraft{
 const d=JSON.parse(raw);
 if(!d||typeof d.base!=='string'||!d.layout||d.layout.version!==1||!Array.isArray(d.layout.sections))throw new Error('Rascunho inválido.');
 // Drafts may contain unfinished button destinations. They remain editable but
 // are never accepted as publishable links until strict server validation passes.
 const layout=normalizeHome(d.layout,brand,{},false,true);
 const s=d.selection;
 const selection:EditorSelection|undefined=s&&typeof s.selected==='string'&&typeof s.slideId==='string'&&typeof s.layerId==='string'&&DEVICES.includes(s.device)&&(s.theme==='light'||s.theme==='dark')?{selected:s.selected,slideId:s.slideId,layerId:s.layerId,device:s.device,theme:s.theme}:undefined;
 return {base:d.base,layout,selection,automatic:d.automatic===true};
}
