export type MonitoringIntake={
 booking_id:string;kind:"conversation"|"correction"|null;topic:string|null;goal:string|null;
 preferred_rubric_id:string|null;preferred_rubric_title:string|null;has_pdf?:boolean;
};
export const intakeKindLabel=(kind:MonitoringIntake["kind"]|undefined)=>
 kind==="conversation"?"Orientação e conversa":kind==="correction"?"Correção de redação":"Tipo não informado";
