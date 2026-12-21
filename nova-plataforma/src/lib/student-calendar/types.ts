export const CALENDAR_KINDS = {
  interactive:{label:"Monitoria interativa",color:"#38bdf8"},
  essay:{label:"Monitoria de redação",color:"#c4a5ff"},
  simulado:{label:"Simulados",color:"#fbbf24"},
  mentorship:{label:"Mentoria",color:"#34d399"},
  study:{label:"Atividades extras",color:"#f472b6"},
  goal:{label:"Metas",color:"#a3e635"},
  lesson:{label:"Aula particular",color:"#fb923c"}
} as const;
export type CalendarKind=keyof typeof CALENDAR_KINDS;
export type CalendarEvent={
  id:string;day:string;kind:CalendarKind;title:string;detail?:string;start?:string;end?:string;
  status?:string;href:string;meeting?:string;recording?:string;action?:{type:"goal"|"task";id:string;completed:boolean};
};
export type CalendarData={events:CalendarEvent[];errors:string[]};
