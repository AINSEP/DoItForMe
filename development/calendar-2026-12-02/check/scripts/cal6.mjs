import { launch } from './launch.mjs';
import { readFileSync } from 'node:fs';
const out='development/calendar-2026-12-02/check/';
const b=await launch();
const done=async()=>{await b.close();process.exit(0)};
setTimeout(()=>{console.log('HARD TIMEOUT');process.exit(2)},100000);
try{
const ctx=await b.newContext({viewport:{width:1280,height:900}});
const p=await ctx.newPage();
p.on('console',m=>m.type()==='error'&&console.log('ERR',m.text().slice(0,200)));
p.on('response',r=>r.status()>=400&&console.log('HTTP',r.status(),r.url().slice(0,120)));
await p.goto('http://localhost:5257/#/calendar');await p.waitForTimeout(3500);
const later=p.getByRole('button',{name:'Set up later'}); if(await later.count()) await later.click();
const shot=n=>p.screenshot({path:out+n+'.png'});
const log=(...a)=>console.log(...a);
const fake=()=>JSON.parse(readFileSync('.difm-test/check-data/fake-calendar.json')).events.map(e=>`${e.id}:${e.summary}:${e.start.dateTime??e.start.date}->${e.end.dateTime??e.end.date}`);
const approval=async(accept)=>{const d=p.getByRole('button',{name:accept?'Approve':'Decline'});await d.waitFor({timeout:8000});await d.click();await p.waitForTimeout(1500)};
await p.getByRole('button',{name:'Month',exact:true}).click();await p.waitForTimeout(800);

await p.getByRole('button',{name:'Week',exact:true}).click();await p.getByRole('button',{name:'Today'}).click();await p.waitForTimeout(800);
await p.getByRole('button',{name:'Next period'}).click();await p.waitForTimeout(1000);
const slot2=p.locator('.fc-timegrid-slot-lane[data-time="15:00:00"]').first();await slot2.scrollIntoViewIfNeeded();await p.waitForTimeout(300);
const s2=await slot2.boundingBox();
const thu=p.locator('.fc-col-header-cell',{hasText:'12/8'}).first();const tb=await thu.boundingBox();
await p.mouse.click(tb.x+tb.width/2,s2.y+4);await p.waitForTimeout(800);await shot('12-create-dialog');
let dlg=p.locator('.difm-dialog--small');
log('create fields',await dlg.locator('input,select').evaluateAll(e=>e.map(x=>x.type+':'+x.value)));
await dlg.getByLabel('Title').fill('Call mom');
await dlg.locator('select').selectOption('all');
await dlg.getByRole('button',{name:'Review changes'}).click();
await p.waitForTimeout(1500);await shot('13-create-approval');
await approval(true);log('after create',fake());await shot('14-after-create');
// month: click a day, then New event icon
await p.getByRole('button',{name:'Month',exact:true}).click();await p.waitForTimeout(800);
await p.locator('.fc-daygrid-day[data-date="2026-12-15"]').click();await p.waitForTimeout(600);await shot('15-month-click-create');
dlg=p.locator('.difm-dialog--small');
log('month create fields',await dlg.locator('input,select').evaluateAll(e=>e.map(x=>x.type+':'+x.value)));
await dlg.getByLabel('Title').fill('Field visit');
await dlg.getByRole('button',{name:'Review changes'}).click();await approval(false);
await p.getByRole('button',{name:'New event'}).click();await p.waitForTimeout(600);await shot('16-new-event-icon');
await p.locator('.difm-dialog--small').getByRole('button',{name:'Cancel'}).click();await p.waitForTimeout(400);
// invalid: end before start
await p.getByRole('button',{name:'New event'}).click();dlg=p.locator('.difm-dialog--small');
await dlg.getByLabel('Title').fill('Bad');await dlg.getByLabel('End date (exclusive)').fill('2020-01-01');
await dlg.getByRole('button',{name:'Review changes'}).click();await p.waitForTimeout(500);await shot('17-invalid');
log('invalid msg',await dlg.getByRole('alert').allInnerTexts());
await dlg.getByRole('button',{name:'Close'}).click();
// month drag the task to another day
const task=p.locator('.fc-event',{hasText:'Send the agenda'}).first();const tbx=await task.boundingBox();
const tgt=await p.locator('.fc-daygrid-day[data-date="2026-12-16"]').boundingBox();
await p.mouse.move(tbx.x+10,tbx.y+8);await p.mouse.down();await p.mouse.move(tbx.x+30,tbx.y+30,{steps:4});await p.mouse.move(tgt.x+tgt.width/2,tgt.y+30,{steps:12});await p.mouse.up();await p.waitForTimeout(2000);await shot('18-task-dragged');
log('notice',await p.locator('.difm-calendar-notice').allInnerTexts());
// select a task, move dialog
await p.locator('.fc-event',{hasText:'Send the agenda'}).first().click();await p.waitForTimeout(400);
await p.getByRole('button',{name:'Move task due date'}).click();await p.waitForTimeout(500);await shot('19-move-task-dialog');
dlg=p.locator('.difm-dialog--small');await dlg.getByLabel('Due date').fill('2026-12-11');await dlg.getByRole('button',{name:'Save'}).click();await p.waitForTimeout(1500);await shot('20-task-moved');
log('notice2',await p.locator('.difm-calendar-notice').allInnerTexts());
// sources tab, refresh
await p.getByRole('tab',{name:'Sources'}).click();await p.waitForTimeout(500);await shot('21-sources');
await p.getByRole('button',{name:'Refresh calendar'}).click();await p.waitForTimeout(1500);await shot('22-refreshed');
// dark + ES
await p.getByRole('tab',{name:'Events'}).click();
}catch(e){console.log('FAIL',e.message.slice(0,400));try{await p.screenshot({path:out+'zz-fail.png'})}catch{}}
await done();
