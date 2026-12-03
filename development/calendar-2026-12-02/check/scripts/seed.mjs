import { writeFileSync } from 'node:fs';
const d=(n,h)=>{const x=new Date(2026,11,3+n,h,0,0);const p=v=>String(v).padStart(2,'0');return `${x.getFullYear()}-${p(x.getMonth()+1)}-${p(x.getDate())}T${p(x.getHours())}:00:00Z`};
const ev=(id,s,a,b,etag='1')=>({id,summary:s,etag:JSON.stringify(etag),status:'confirmed',start:{dateTime:a},end:{dateTime:b}});
writeFileSync('.difm-test/check-data/fake-calendar.json',JSON.stringify({events:[
 ev('dentist','Dentist appointment',d(4,10),d(4,11)),
 ev('standup','Team standup',d(1,9),d(1,10)),
 ev('lunch','Lunch with Ana',d(2,12),d(2,13)),
 ev('review','Quarterly review',d(6,14),d(6,16)),
 ev('gym','Gym',d(0,18),d(0,19)),
 {id:'offsite',summary:'Offsite',etag:'"1"',status:'confirmed',start:{date:'2026-12-10'},end:{date:'2026-12-12'}},
]}));
