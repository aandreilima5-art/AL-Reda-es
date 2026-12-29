import type {Kind} from "./types";
export type PrintItem={number:number;kind:Kind;stem:string;options:string[];image_url:string|null;annulled:boolean;unavailable:boolean};
export type PrintExam={title:string;items:PrintItem[];official:boolean};
export type PrintScope="exam"|"run"|"official";
