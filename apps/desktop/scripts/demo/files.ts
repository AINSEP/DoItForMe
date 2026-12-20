import { renderLocalSvg } from '../../src/main/composition/bridges/library-io.ts';
import { PDFDocument, type PDFFont, type PDFPage, StandardFonts, rgb } from 'pdf-lib';
import { cooperative, people } from './content.ts';

const paper = rgb(0.97, 0.98, 0.98);
const ink = rgb(0.07, 0.2, 0.2);
const green = rgb(0.12, 0.38, 0.33);

export function siteMap({ heading, accent }: { heading: string; accent: string }) {
  return renderLocalSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="800" height="440" viewBox="0 0 800 440">
    <rect width="800" height="440" fill="#f3eee2"/>
    <path d="M0 295 C130 230 220 370 360 306 S570 194 800 263 V440 H0Z" fill="#bad9d5"/>
    <path d="M60 325 Q175 250 215 245 H545 Q607 245 710 165" fill="none" stroke="${accent}" stroke-width="16" stroke-linecap="round"/>
    <rect x="230" y="120" width="190" height="90" rx="13" fill="#d4ddbf"/><rect x="470" y="140" width="142" height="72" rx="13" fill="#eacbaa"/>
    <circle cx="94" cy="306" r="12" fill="#fff" stroke="${accent}" stroke-width="4"/>
    <circle cx="710" cy="165" r="12" fill="#fff" stroke="${accent}" stroke-width="4"/>
    <g font-family="sans-serif" fill="#203635"><text x="42" y="68" font-size="34" font-weight="700">${heading}</text>
    <text x="250" y="170" font-size="21">Moonpool Room</text><text x="493" y="183" font-size="21">Dry Store</text>
    <text x="43" y="357" font-size="22">East Ramp</text><text x="605" y="129" font-size="20">Check-in</text>
    <text x="42" y="413" font-size="16">LANTERN KELP COOPERATIVE · FICTIONAL TRAINING MAP</text></g>
  </svg>`);
}

function scanImage() {
  return renderLocalSvg(`<svg xmlns="http://www.w3.org/2000/svg" width="760" height="1050">
    <rect width="760" height="1050" fill="#f9f8ee"/>
    <path d="M28 16 V1032 M39 16 V1032" stroke="#d2cec0" stroke-width="2"/>
    <g transform="rotate(-1 380 525)" font-family="sans-serif" fill="#191d1c">
      <text x="75" y="125" font-size="42" font-weight="bold">MOONPOOL RECEIVING LOG</text>
      <text x="75" y="177" font-size="24">Lantern Kelp Cooperative | Fictional training record</text>
      <path d="M75 207 H690 M75 493 H690" stroke="#555"/>
      <g font-size="30">
        <text x="75" y="275">Receiving code: KELP-4827</text>
        <text x="75" y="331">Crates received: 24</text>
        <text x="75" y="387">Damaged crates: 2</text>
        <text x="75" y="443">Station: East Ramp</text>
        <text x="75" y="566">Checked by: Moro Driftwisp</text>
        <text x="75" y="622">Hold damaged crates in the Dry Store.</text>
      </g>
    </g>
  </svg>`);
}

type Page = { heading: string; lines: string[] };
type FormKind = 'access' | 'expense';
type PdfSpec = { name: string; pages: Page[]; form?: FormKind; signature?: boolean };
const section = (heading: string, ...lines: string[]): Page => ({ heading, lines });

const printedPdfs: PdfSpec[] = [
  { name: 'Moonpool Studio Lease.pdf', signature: true, pages: [
    section('Moonpool Studio Lease', 'Tenant: Zibbi Quillfin, acting for Lantern Kelp Cooperative.', 'Lessor: Tideglass Moon-Shed Register (fictional).',
      'Premises: Moonpool Field Room and Dry Store, via the East Ramp.', 'Training term: 1 March through 31 May 2031.', 'Monthly rent: 420 demo credits. Security deposit: 120 demo credits.'),
    section('Access and responsibilities', 'Keep the eastern landing clear and record any damage at closing.', 'Report missing lanterns to the welcome desk within one working day.',
      'No public entry after 18:00. The lease does not include the west loading bay.', 'The tenant may keep 24 reusable crates in the Dry Store.'),
    section('Tenant acceptance', 'Review the terms on pages 1 and 2 before signing.', 'Tenant signer: Zibbi Quillfin.', 'This sample agreement has no legal effect.') ] },
  { name: 'Tideglass Kiosk Lease.pdf', pages: [section('Tideglass Kiosk Lease', 'Booth K-12 at the fictional Tideglass bazaar.', 'Licensee: Moro Driftwisp.', 'Monthly demonstration fee: 90 demo credits.')] },
  { name: 'East Ramp Lease Addendum.pdf', pages: [section('East Ramp Lease Addendum', 'This changes the Moonpool Studio Lease.', 'The East Ramp remains the only step-free entrance.', 'Keep a minimum clear path of 1.5 meters at the check-in table.')] },
  { name: 'Moonpool Volunteer Access Form.pdf', form: 'access', pages: [
    section('Moonpool Volunteer Access Form', 'Complete the volunteer and contact fields for the Lantern Kelp pilot.', 'Contact details in this form should use example.invalid.'),
    section('Access and availability', 'Select whether you need step-free access and enter a preferred shift.'),
    section('Desk review', 'Enter the name of the shift lead who reviewed the request.') ] },
  { name: 'Lantern Expense Claim Form.pdf', form: 'expense', pages: [
    section('Lantern Expense Claim Form', 'Use this form for training expenses in demo credits.'),
    section('Claim notes', 'Add a short reason and reference to the relevant crate or station.') ] },
  { name: 'Moonpool Gate Inspection.pdf', pages: [
    section('Moonpool Gate Inspection', 'Inspector: Talla Puddlewick.', 'Ramp mat lies flat and the East Ramp is fully open.', 'One bollard light is out at marker M-7.'),
    section('Follow-up', 'Leave a temporary lamp at M-7 until the next desk inspection.') ] },
  { name: 'Dry Store Receiving Receipt.pdf', pages: [section('Dry Store Receiving Receipt', 'Receiver: Moro Driftwisp.', 'Receipt R-028 covers 24 crates, four lamps and two spare ramps.', 'Two crates held for inspection after rain.')] },
  { name: 'Cooperative Assembly Pack.pdf', pages: [
    section('Cooperative Assembly Pack', 'Agenda: access, equipment, and a review of volunteer check-in.'),
    section('Budget motion', 'Keep the pilot ceiling at 12,800 demo credits.'),
    section('Equipment appendix', 'Moving from disposable boxes to 24 reusable crates.'),
    section('Decision log', 'East Ramp access and 18:00 closing were agreed in the training exercise.') ] },
  { name: 'Moonpool Loading Permit.pdf', pages: [section('Moonpool Loading Permit', 'Driver alias: Nim Sprocketgill.', 'Access: loading rail only, during the staffed delivery window.', 'Expires at end of the pilot training period.')] },
];

function drawFields(pdf: PDFDocument, page: PDFPage, regular: PDFFont, form: NonNullable<PdfSpec['form']>, index: number) {
  const fields = form === 'access' ? [['VolunteerName', 'Email'], ['PreferredShift', 'StepFree'], ['ReviewerName']] : [['ClaimantName', 'ClaimAmount'], ['ClaimReason']];
  for (const [row, field] of fields[index]!.entries()) {
    const y = 560 - row * 84;
    page.drawText(field.replace(/([a-z])([A-Z])/g, '$1 $2'), { x: 44, y: y + 35, size: 12, font: regular, color: ink });
    if (field === 'StepFree') pdf.getForm().createCheckBox(field).addToPage(page, { x: 44, y, width: 22, height: 22 });
    else pdf.getForm().createTextField(field).addToPage(page, { x: 44, y, width: 315, height: 27, font: regular });
  }
}

function drawSignatureLines(page: PDFPage, regular: PDFFont) {
  for (const [x, label] of [[114, 'Tenant signature'], [338, 'Date']] as const) {
    page.drawLine({ start: { x, y: 252 }, end: { x: x + 152, y: 252 }, thickness: 1, color: ink });
    page.drawText(label, { x, y: 235, size: 11, font: regular, color: ink });
  }
}

async function printedPdf({ pages, form, signature }: PdfSpec) {
  const pdf = await PDFDocument.create();
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  for (const [index, { heading, lines }] of pages.entries()) {
    const page = pdf.addPage([612, 792]);
    page.drawRectangle({ x: 0, y: 0, width: 612, height: 792, color: paper });
    page.drawRectangle({ x: 44, y: 706, width: 524, height: 4, color: green });
    page.drawText(heading, { x: 44, y: 733, size: 23, color: ink, font: bold });
    page.drawText(`${cooperative} | FICTIONAL DEMO`, { x: 44, y: 681, size: 11, color: green, font: bold });
    for (const [number, line] of lines.entries()) page.drawText(line, { x: 44, y: 646 - number * 25, size: 11, font: regular, color: ink });
    page.drawText(`Training sample  |  ${index + 1} / ${pages.length}`, { x: 44, y: 35, size: 10, font: regular, color: green });
    if (signature && index === 2) drawSignatureLines(page, regular);
    if (form) drawFields(pdf, page, regular, form, index);
  }
  return pdf.save();
}

export async function pdfSamples() {
  const scan = await PDFDocument.create();
  const image = await scan.embedPng(await scanImage());
  scan.addPage([608, 840]).drawImage(image, { x: 0, y: 0, width: 608, height: 840 });
  return [...await Promise.all(printedPdfs.map(async (spec) => ({ name: spec.name, bytes: await printedPdf(spec) }))),
    { name: 'Moonpool Receiving Scan.pdf', bytes: await scan.save() }];
}

export const audioNames = ['Moonpool field cue.wav', 'Tideglass desk cue.wav', 'East Ramp return cue.wav'];
export function audioCue(index: number) {
  const rate = 16_000;
  const duration = 5 + index;
  const samples = rate * duration;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let frame = 0; frame < samples; frame++) {
    const seconds = frame / rate;
    const cue = Math.floor(seconds / 0.7);
    const decay = Math.max(0, 1 - (seconds % 0.7) * 3);
    const hz = [261.63, 329.63, 392, 523.25][(cue + index) % 4]!;
    const tone = Math.sin(seconds * hz * Math.PI * 2) * decay;
    const fade = Math.min(1, (seconds % 0.7) * 120, (duration - seconds) * 8);
    wav.writeInt16LE(Math.round(tone * fade * 7000), 44 + frame * 2);
  }
  return wav;
}

export function actionSource(date: (offset: number) => string) {
  return [
    { title: 'Check the spare lamp charger', owner: people[3]!, dueDate: date(2) },
    { title: 'Confirm the east gate handoff', owner: people[0]!, dueDate: date(4) },
    { title: 'Recount the Dry Store inventory', owner: people[1]!, dueDate: date(6) },
    { title: 'Update the welcome desk printout', owner: people[2]!, dueDate: date(8) },
  ].map(({ title, owner, dueDate }, i) => ({
    kind: 'todo' as const, title, owner, dueDate, page: null, location: `Line ${i + 3}`,
    quote: `${owner} will ${title[0]!.toLowerCase() + title.slice(1)} by ${dueDate}.`,
  }));
}
